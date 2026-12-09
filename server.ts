import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { XMLParser } from "fast-xml-parser";

interface NormalizedCamera {
  id: string;
  name: string;
  description: string;
  latitude: number;
  longitude: number;
  imageUrl?: string;
  thumbUrl?: string;
  highway?: string;
  direction?: string;
  region?: string;
  offline?: boolean;
  underMaintenance?: boolean;
  type: "traffic" | "speed";
}

interface NormalizedIncident {
  id: string;
  name: string;
  description: string;
  latitude: number;
  longitude: number;
  type: "incident" | "roadworks" | "warning";
  impact: "low" | "medium" | "high";
}

interface CachedPayload {
  cameras: NormalizedCamera[];
  incidents: NormalizedIncident[];
  updatedAt: number;
}

const NZTA_ORIGIN = "https://trafficnz.info";
const CACHE_TTL_MS = 60_000;
const STALE_TTL_MS = 5 * 60_000;

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_"
});

let nztaCache: CachedPayload | null = null;
let inFlightFetch: Promise<CachedPayload> | null = null;

function resolveNztaUrl(pathOrUrl?: string): string {
  if (!pathOrUrl) return "";
  if (pathOrUrl.startsWith("http://") || pathOrUrl.startsWith("https://")) {
    return pathOrUrl;
  }
  return `${NZTA_ORIGIN}${pathOrUrl.startsWith("/") ? "" : "/"}${pathOrUrl}`;
}

function parseWktCoordinate(wkt?: string): { latitude: number; longitude: number } | null {
  if (!wkt || typeof wkt !== "string") return null;
  const matches = [...wkt.matchAll(/(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g)];
  if (matches.length === 0) return null;
  const mid = matches[Math.floor(matches.length / 2)];
  const longitude = parseFloat(mid[1]);
  const latitude = parseFloat(mid[2]);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}

function mapRestV4Camera(c: any): NormalizedCamera {
  const textToCheck = `${c.name || ""} ${c.description || ""} ${c.group || ""}`;
  const isSpeed = /\b(speed|red[- ]?light|safety camera)\b/i.test(textToCheck);
  return {
    id: `nzta-${c.id ?? Math.random().toString(36).slice(2, 11)}`,
    name: String(c.name || c.description || "Traffic Camera").trim(),
    description: String(c.description || c.highway || "NZTA Traffic Camera").trim(),
    latitude: Number(c.latitude ?? c.lat ?? 0),
    longitude: Number(c.longitude ?? c.lon ?? 0),
    imageUrl: resolveNztaUrl(c.imageUrl || c.url) || undefined,
    thumbUrl: resolveNztaUrl(c.thumbUrl) || undefined,
    highway: c.highway && c.highway !== "NA" ? String(c.highway) : undefined,
    direction: c.direction && c.direction !== "NA" ? String(c.direction) : undefined,
    region: c.region?.name ? String(c.region.name) : undefined,
    offline: Boolean(c.offline === true || c.offline === "true") || undefined,
    underMaintenance: Boolean(c.underMaintenance === true || c.underMaintenance === "true") || undefined,
    type: isSpeed ? "speed" : "traffic"
  };
}

function mapRestV4Event(ev: any): NormalizedIncident | null {
  const coords =
    parseWktCoordinate(ev.geometry) ||
    (Number.isFinite(Number(ev.latitude ?? ev.lat)) && Number.isFinite(Number(ev.longitude ?? ev.lon))
      ? { latitude: Number(ev.latitude ?? ev.lat), longitude: Number(ev.longitude ?? ev.lon) }
      : null);

  if (!coords || (coords.latitude === 0 && coords.longitude === 0)) return null;

  const rawType = String(ev.eventType || ev.type || "").toLowerCase();
  const type: NormalizedIncident["type"] = rawType.includes("work")
    ? "roadworks"
    : rawType.includes("warning") || rawType.includes("hazard")
      ? "warning"
      : "incident";

  const rawImpact = String(ev.impact || "").toLowerCase();
  const impact: NormalizedIncident["impact"] =
    rawImpact.includes("closed") || rawImpact.includes("high")
      ? "high"
      : rawImpact.includes("delay") || rawImpact.includes("restriction") || rawImpact.includes("medium")
        ? "medium"
        : "low";

  return {
    id: `event-${ev.id ?? Math.random().toString(36).slice(2, 11)}`,
    name: String(ev.locationArea || ev.eventDescription || ev.name || "Traffic Event").trim(),
    description: String(ev.eventComments || ev.eventDescription || ev.description || "").trim(),
    latitude: coords.latitude,
    longitude: coords.longitude,
    type,
    impact
  };
}

function parseCamerasPayload(result: { data: string; isXml: boolean } | null): NormalizedCamera[] {
  if (!result || !result.data) return [];
  try {
    if (result.isXml) {
      const parsed = xmlParser.parse(result.data);
      const list = parsed.response?.camera || parsed.cameras?.camera || parsed.traffic?.camera || [];
      return (Array.isArray(list) ? list : [list])
        .map(mapRestV4Camera)
        .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude) && (c.latitude !== 0 || c.longitude !== 0));
    }
    const json = JSON.parse(result.data);
    const restCameras = json.response?.camera;
    if (restCameras) {
      const list = Array.isArray(restCameras) ? restCameras : [restCameras];
      return list
        .map(mapRestV4Camera)
        .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude) && (c.latitude !== 0 || c.longitude !== 0));
    }
    if (json.features) {
      return json.features
        .map((f: any) => ({
          id: `arcgis-${f.attributes?.OBJECTID?.toString() || Math.random().toString(36).slice(2, 11)}`,
          name: f.attributes?.LocationName || "Traffic Camera",
          description: f.attributes?.Description || "",
          latitude: Number(f.attributes?.Latitude || f.geometry?.y || 0),
          longitude: Number(f.attributes?.Longitude || f.geometry?.x || 0),
          imageUrl: resolveNztaUrl(f.attributes?.ImageUrl || f.attributes?.URL) || undefined,
          type: "traffic" as const
        }))
        .filter((c: NormalizedCamera) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude) && (c.latitude !== 0 || c.longitude !== 0));
    }
  } catch (e) {
    console.warn("Error parsing cameras:", e);
  }
  return [];
}

function parseIncidentsPayload(result: { data: string; isXml: boolean } | null): NormalizedIncident[] {
  if (!result || !result.data) return [];
  try {
    if (result.isXml) {
      const parsed = xmlParser.parse(result.data);
      const list = parsed.response?.roadevent || parsed.incidents?.incident || parsed.traffic?.incident || [];
      return (Array.isArray(list) ? list : [list])
        .map(mapRestV4Event)
        .filter((i): i is NormalizedIncident => i !== null);
    }
    const json = JSON.parse(result.data);
    const restEvents = json.response?.roadevent;
    if (restEvents) {
      const list = Array.isArray(restEvents) ? restEvents : [restEvents];
      return list.map(mapRestV4Event).filter((i): i is NormalizedIncident => i !== null);
    }
    if (json.features) {
      return json.features
        .map((f: any) => ({
          id: `arcgis-ev-${f.attributes?.OBJECTID?.toString() || Math.random().toString(36).slice(2, 11)}`,
          name: f.attributes?.EventName || f.attributes?.Description || "Traffic Incident",
          description: f.attributes?.Description || "",
          latitude: Number(f.attributes?.Latitude || f.geometry?.y || 0),
          longitude: Number(f.attributes?.Longitude || f.geometry?.x || 0),
          type: (f.attributes?.EventType === "Roadworks" ? "roadworks" : "incident") as NormalizedIncident["type"],
          impact: (f.attributes?.ImpactLevel || "medium").toLowerCase() as NormalizedIncident["impact"]
        }))
        .filter((i: NormalizedIncident) => Number.isFinite(i.latitude) && Number.isFinite(i.longitude) && (i.latitude !== 0 || i.longitude !== 0));
    }
  } catch (e) {
    console.warn("Error parsing incidents:", e);
  }
  return [];
}

async function fetchUpstream(urls: string[]) {
  for (const url of urls) {
    try {
      const response = await fetch(url, {
        headers: { Accept: "application/json, application/xml, text/xml" },
        signal: AbortSignal.timeout(8000)
      });
      if (response.ok) {
        const contentType = response.headers.get("content-type") || "";
        const text = await response.text();
        const isXml = contentType.includes("xml") || text.trim().startsWith("<");
        if (!isXml) {
          try {
            const parsed = JSON.parse(text);
            if (parsed && parsed.error) {
              console.warn(`NZTA upstream ${url} returned API error:`, parsed.error.message || parsed.error.code);
              continue;
            }
          } catch {
            continue;
          }
        }
        return { data: text, isXml };
      }
      console.warn(`NZTA upstream ${url} returned ${response.status}`);
    } catch (e) {
      console.warn(`NZTA upstream ${url} unavailable:`, e instanceof Error ? e.message : String(e));
    }
  }
  return null;
}

async function refreshNztaCache(): Promise<CachedPayload> {
  if (inFlightFetch) return inFlightFetch;

  const endpoints = {
    cameras: [
      "https://trafficnz.info/service/traffic/rest/4/cameras/all",
      "https://services.arcgis.com/CXC70Qhq4B30uC7F/arcgis/rest/services/Traffic_Cameras/FeatureServer/0/query?where=1%3D1&outFields=*&f=json"
    ],
    incidents: [
      "https://trafficnz.info/service/traffic/rest/4/events/all/1",
      "https://services.arcgis.com/CXC70Qhq4B30uC7F/arcgis/rest/services/Traffic_Incidents/FeatureServer/0/query?where=1%3D1&outFields=*&f=json"
    ]
  };

  inFlightFetch = (async () => {
    try {
      const [camerasResult, incidentsResult] = await Promise.all([
        fetchUpstream(endpoints.cameras),
        fetchUpstream(endpoints.incidents)
      ]);

      const payload: CachedPayload = {
        cameras: parseCamerasPayload(camerasResult),
        incidents: parseIncidentsPayload(incidentsResult),
        updatedAt: Date.now()
      };

      if (payload.cameras.length > 0 || payload.incidents.length > 0 || !nztaCache) {
        nztaCache = payload;
      }
      return nztaCache || payload;
    } finally {
      inFlightFetch = null;
    }
  })();

  return inFlightFetch;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Compact, cached proxy for NZTA Traffic Data
  app.get("/api/nzta/data", async (_req, res) => {
    const now = Date.now();
    res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");

    if (nztaCache) {
      const age = now - nztaCache.updatedAt;
      if (age < CACHE_TTL_MS) {
        return res.json({ cameras: nztaCache.cameras, incidents: nztaCache.incidents });
      }
      if (age < STALE_TTL_MS) {
        void refreshNztaCache();
        return res.json({ cameras: nztaCache.cameras, incidents: nztaCache.incidents });
      }
    }

    const fresh = await refreshNztaCache();
    res.json({ cameras: fresh.cameras, incidents: fresh.incidents });
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath, { maxAge: "1d" }));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    // Pre-warm NZTA cache in background so initial page load is instant
    void refreshNztaCache();
  });
}

startServer();
