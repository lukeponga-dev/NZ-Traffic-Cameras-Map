import speedCamerasData from "../data/speed_cameras.json";

export interface NZTACamera {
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

export interface NZTAIncident {
  id: string;
  name: string;
  description: string;
  latitude: number;
  longitude: number;
  type: "incident" | "roadworks" | "warning";
  impact: "low" | "medium" | "high";
}

const CLIENT_CACHE_KEY = "nzta_traffic_cache_v1";
const CLIENT_CACHE_MAX_AGE_MS = 15 * 60 * 1000;

let cachedLocalSpeedCameras: NZTACamera[] | null = null;

export function getLocalSpeedCameras(): NZTACamera[] {
  if (cachedLocalSpeedCameras) return cachedLocalSpeedCameras;
  try {
    cachedLocalSpeedCameras = (speedCamerasData.features || [])
      .map((f: any) => ({
        id: `speed-${f.properties?.id || Math.random().toString(36).slice(2, 11)}`,
        name: f.properties?.cameraName || "Speed Camera",
        description: `${f.properties?.cameraType || "Speed Camera"} in ${f.properties?.suburb || ""}, ${f.properties?.region || ""}. Primary road: ${f.properties?.roadPrimary || "N/A"}.`,
        latitude: Number(f.geometry?.coordinates?.[1]),
        longitude: Number(f.geometry?.coordinates?.[0]),
        region: f.properties?.region || undefined,
        highway: f.properties?.roadPrimary || undefined,
        type: "speed" as const
      }))
      .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude) && (c.latitude !== 0 || c.longitude !== 0));
    return cachedLocalSpeedCameras;
  } catch (error) {
    console.warn("Error reading local speed cameras:", error);
    return [];
  }
}

function deduplicateCameras(cameras: NZTACamera[]): NZTACamera[] {
  const seen = new Set<string>();
  return cameras.filter((cam) => {
    if (seen.has(cam.id)) return false;
    seen.add(cam.id);
    return true;
  });
}

export function getInitialNZTAData(): { cameras: NZTACamera[]; incidents: NZTAIncident[] } {
  const localSpeed = getLocalSpeedCameras();
  try {
    const raw = localStorage.getItem(CLIENT_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        typeof parsed.updatedAt === "number" &&
        Date.now() - parsed.updatedAt < CLIENT_CACHE_MAX_AGE_MS &&
        Array.isArray(parsed.cameras)
      ) {
        return {
          cameras: deduplicateCameras([...parsed.cameras, ...localSpeed]),
          incidents: Array.isArray(parsed.incidents) ? parsed.incidents : []
        };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { cameras: localSpeed, incidents: [] };
}

export async function fetchNZTAData(): Promise<{ cameras: NZTACamera[]; incidents: NZTAIncident[] }> {
  const localSpeedCameras = getLocalSpeedCameras();

  try {
    const response = await fetch("/api/nzta/data");
    if (!response.ok) throw new Error(`Proxy error: ${response.status}`);

    const data = await response.json();
    const liveCameras: NZTACamera[] = Array.isArray(data.cameras) ? data.cameras : [];
    const liveIncidents: NZTAIncident[] = Array.isArray(data.incidents) ? data.incidents : [];

    if (liveCameras.length === 0 && liveIncidents.length === 0) {
      const mock = getMockData();
      return {
        cameras: deduplicateCameras([...localSpeedCameras, ...mock.cameras]),
        incidents: mock.incidents
      };
    }

    const incidents = liveIncidents.length > 0 ? liveIncidents : getMockData().incidents;

    try {
      localStorage.setItem(
        CLIENT_CACHE_KEY,
        JSON.stringify({ cameras: liveCameras, incidents, updatedAt: Date.now() })
      );
    } catch {
      // Ignore quota errors
    }

    return {
      cameras: deduplicateCameras([...liveCameras, ...localSpeedCameras]),
      incidents
    };
  } catch (error) {
    console.warn("Using offline traffic dataset:", error instanceof Error ? error.message : String(error));
    const initial = getInitialNZTAData();
    if (initial.cameras.length > localSpeedCameras.length) {
      return initial;
    }
    const mock = getMockData();
    return {
      cameras: deduplicateCameras([...localSpeedCameras, ...mock.cameras]),
      incidents: mock.incidents
    };
  }
}

function getMockData(): { cameras: NZTACamera[]; incidents: NZTAIncident[] } {
  return {
    cameras: [
      { id: "c1", name: "Auckland Harbour Bridge", description: "Northbound traffic", latitude: -36.829, longitude: 174.751, type: "traffic" },
      { id: "c2", name: "Wellington Terrace Tunnel", description: "Southbound traffic", latitude: -41.285, longitude: 174.772, type: "traffic" },
      { id: "c3", name: "Christchurch SH1", description: "Main North Road", latitude: -43.483, longitude: 172.601, type: "traffic" },
      { id: "c4", name: "Hamilton Victoria St", description: "City center speed camera", latitude: -37.787, longitude: 175.283, type: "speed" },
      { id: "c5", name: "Dunedin George St", description: "University area", latitude: -45.868, longitude: 170.508, type: "traffic" }
    ],
    incidents: [
      { id: "i1", name: "Crash on SH1", description: "Major delays expected near Drury", latitude: -37.105, longitude: 174.945, type: "incident", impact: "high" },
      { id: "i2", name: "Roadworks SH2", description: "Lane closure for maintenance", latitude: -37.245, longitude: 175.185, type: "roadworks", impact: "medium" },
      { id: "i3", name: "Flooding Alert", description: "Surface water on road near Thames", latitude: -37.138, longitude: 175.54, type: "warning", impact: "medium" },
      { id: "i4", name: "Congestion SH16", description: "Heavy traffic heading West", latitude: -36.862, longitude: 174.732, type: "incident", impact: "medium" }
    ]
  };
}

export async function fetchNZTACameras(): Promise<NZTACamera[]> {
  const data = await fetchNZTAData();
  return data.cameras;
}
