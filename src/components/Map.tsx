import React, { useEffect, useState, useRef, useMemo, useCallback, memo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet-routing-machine/dist/leaflet-routing-machine.css';
import 'leaflet-routing-machine';
import { Camera, Navigation, MapPin, Search, Info, X, Layers, Navigation2, AlertTriangle, Construction, Bell, BellOff, Gauge, ChevronDown, Home } from 'lucide-react';
import { fetchNZTAData, getInitialNZTAData, NZTACamera, NZTAIncident } from '../services/nzta';
import type { MapLaunchOptions } from './HomePage';
import { motion, AnimatePresence } from 'motion/react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// Fix Leaflet marker icons
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
  iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
  shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
});

const cameraIcon = new L.DivIcon({
  html: `<div class="bg-blue-600 p-1.5 rounded-full border-2 border-white shadow-lg"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg></div>`,
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const incidentIcon = new L.DivIcon({
  html: `<div class="bg-orange-600 p-1.5 rounded-full border-2 border-white shadow-lg"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg></div>`,
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const roadworksIcon = new L.DivIcon({
  html: `<div class="bg-yellow-600 p-1.5 rounded-full border-2 border-white shadow-lg"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="18" width="20" height="4" rx="1"/><path d="M10 10l4 4"/><path d="M14 10l-4 4"/><path d="M18 6H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2z"/></svg></div>`,
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const speedCameraIcon = new L.DivIcon({
  html: `<div class="bg-red-600 p-1.5 rounded-full border-2 border-white shadow-lg"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v4"/><path d="m4.93 4.93 2.83 2.83"/><path d="M2 12h4"/><path d="m4.93 19.07 2.83-2.83"/><path d="M12 22v-4"/><path d="m19.07 19.07-2.83-2.83"/><path d="M22 12h-4"/><path d="m19.07 4.93-2.83 2.83"/><path d="M12 12l-4 4"/></svg></div>`,
  className: '',
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

const userIcon = new L.DivIcon({
  html: `<div class="bg-green-500 p-1 rounded-full border-2 border-white shadow-lg animate-pulse"><div class="w-3 h-3 bg-white rounded-full"></div></div>`,
  className: '',
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

function formatGeolocationError(err: GeolocationPositionError): string {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return 'Location permission denied';
    case err.POSITION_UNAVAILABLE:
      return 'Location unavailable';
    case err.TIMEOUT:
      return 'Location request timed out';
    default:
      return err.message || 'Location unavailable';
  }
}

const DEFAULT_NZ_ORIGIN = new L.LatLng(-36.8485, 174.7633); // Auckland CBD fallback

interface RoutingProps {
  start: L.LatLng | null;
  end: L.LatLng | null;
  onRoutesFound?: (routes: any[]) => void;
  onRoutingError?: (message: string) => void;
}

const RoutingMachine = ({ start, end, onRoutesFound, onRoutingError }: RoutingProps) => {
  const map = useMap();
  const routingControlRef = useRef<any>(null);
  const onRoutesFoundRef = useRef(onRoutesFound);
  const onRoutingErrorRef = useRef(onRoutingError);

  useEffect(() => {
    onRoutesFoundRef.current = onRoutesFound;
    onRoutingErrorRef.current = onRoutingError;
  }, [onRoutesFound, onRoutingError]);

  useEffect(() => {
    if (!map) return;

    let control: any = null;
    try {
      control = (L as any).Routing.control({
        waypoints: [],
        routeWhileDragging: false,
        show: false,
        addWaypoints: false,
        draggableWaypoints: false,
        fitSelectedRoutes: false,
        lineOptions: {
          styles: [{ color: '#3b82f6', weight: 6, opacity: 0.8 }]
        }
      }).addTo(map);

      control.on('routesfound', (e: any) => {
        if (onRoutesFoundRef.current) onRoutesFoundRef.current(e.routes || []);
      });

      control.on('routingerror', () => {
        if (onRoutingErrorRef.current) {
          onRoutingErrorRef.current('Unable to calculate driving route right now.');
        }
      });

      routingControlRef.current = control;
    } catch (e) {
      console.warn("Error initializing routing control:", e);
    }

    return () => {
      if (control) {
        try {
          if (control._map || (control.getPlan && control.getPlan() && control.getPlan()._map)) {
            map.removeControl(control);
          }
        } catch (e) {
          console.warn("Error removing routing control:", e);
        }
      }
      routingControlRef.current = null;
    };
  }, [map]);

  useEffect(() => {
    const control = routingControlRef.current;
    if (!control) return;

    try {
      if (!start || !end) {
        control.setWaypoints([]);
        if (onRoutesFoundRef.current) onRoutesFoundRef.current([]);
      } else {
        control.setWaypoints([start, end]);
      }
    } catch (e) {
      console.warn("Error updating route waypoints:", e);
    }
  }, [start, end]);

  return null;
};

const clusterIconCache = new Map<string, L.DivIcon>();
function getClusterIcon(count: number, variant: 'traffic' | 'speed' | 'incident'): L.DivIcon {
  const key = `${variant}-${count}`;
  let icon = clusterIconCache.get(key);
  if (!icon) {
    const bg =
      variant === 'speed' ? 'bg-red-600' :
      variant === 'incident' ? 'bg-orange-600' : 'bg-blue-600';
    const size = count >= 100 ? 38 : count >= 20 ? 34 : 30;
    icon = new L.DivIcon({
      html: `<div class="${bg} text-white font-bold text-xs tabular-nums rounded-full border-2 border-white shadow-lg flex items-center justify-center" style="width:${size}px;height:${size}px;">${count}</div>`,
      className: '',
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    });
    clusterIconCache.set(key, icon);
  }
  return icon;
}

interface ClusterBucket<T> {
  key: string;
  latitude: number;
  longitude: number;
  items: T[];
}

function clusterByGrid<T extends { id: string; latitude: number; longitude: number }>(
  items: T[],
  bounds: L.LatLngBounds | null,
  zoom: number
): ClusterBucket<T>[] {
  const visible = bounds
    ? items.filter((item) => bounds.contains([item.latitude, item.longitude]))
    : items;

  if (zoom >= 10) {
    return visible.map((item) => ({
      key: item.id,
      latitude: item.latitude,
      longitude: item.longitude,
      items: [item]
    }));
  }

  const cellSize = 48 / Math.pow(2, Math.max(zoom - 3, 1));
  const buckets = new Map<string, { latSum: number; lngSum: number; items: T[] }>();

  for (const item of visible) {
    const gx = Math.floor(item.latitude / cellSize);
    const gy = Math.floor(item.longitude / cellSize);
    const key = `${gx}:${gy}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { latSum: 0, lngSum: 0, items: [] };
      buckets.set(key, bucket);
    }
    bucket.latSum += item.latitude;
    bucket.lngSum += item.longitude;
    bucket.items.push(item);
  }

  const result: ClusterBucket<T>[] = [];
  buckets.forEach((b, key) => {
    result.push({
      key,
      latitude: b.latSum / b.items.length,
      longitude: b.lngSum / b.items.length,
      items: b.items
    });
  });
  return result;
}

interface MapDataLayersProps {
  cameras: NZTACamera[];
  incidents: NZTAIncident[];
  showTrafficCameras: boolean;
  showSpeedCameras: boolean;
  showIncidents: boolean;
  onNavigate: (lat: number, lng: number) => void;
}

const MapDataLayers = memo(({
  cameras,
  incidents,
  showTrafficCameras,
  showSpeedCameras,
  showIncidents,
  onNavigate
}: MapDataLayersProps) => {
  const map = useMap();
  const [viewState, setViewState] = useState<{ bounds: L.LatLngBounds; zoom: number }>(() => ({
    bounds: map.getBounds().pad(0.35),
    zoom: map.getZoom()
  }));

  useMapEvents({
    moveend: () => {
      setViewState({ bounds: map.getBounds().pad(0.35), zoom: map.getZoom() });
    },
    zoomend: () => {
      setViewState({ bounds: map.getBounds().pad(0.35), zoom: map.getZoom() });
    }
  });

  const trafficBuckets = useMemo(() => {
    if (!showTrafficCameras) return [];
    const list = cameras.filter((c) => c.type === 'traffic');
    return clusterByGrid(list, viewState.bounds, viewState.zoom);
  }, [cameras, showTrafficCameras, viewState]);

  const speedBuckets = useMemo(() => {
    if (!showSpeedCameras) return [];
    const list = cameras.filter((c) => c.type === 'speed');
    return clusterByGrid(list, viewState.bounds, viewState.zoom);
  }, [cameras, showSpeedCameras, viewState]);

  const incidentBuckets = useMemo(() => {
    if (!showIncidents) return [];
    return clusterByGrid(incidents, viewState.bounds, viewState.zoom);
  }, [incidents, showIncidents, viewState]);

  const zoomToCluster = useCallback((lat: number, lng: number) => {
    map.setView([lat, lng], Math.min(viewState.zoom + 3, 12), { animate: true });
  }, [map, viewState.zoom]);

  return (
    <>
      {trafficBuckets.map((bucket) => {
        if (bucket.items.length > 1) {
          return (
            <Marker
              key={`tc-${bucket.key}`}
              position={[bucket.latitude, bucket.longitude]}
              icon={getClusterIcon(bucket.items.length, 'traffic')}
              eventHandlers={{ click: () => zoomToCluster(bucket.latitude, bucket.longitude) }}
            />
          );
        }
        const camera = bucket.items[0];
        return (
          <Marker
            key={camera.id}
            position={[camera.latitude, camera.longitude]}
            icon={cameraIcon}
          >
            <Popup>
              <div className="p-1 max-w-xs min-w-[200px]">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wide bg-blue-100 text-blue-700">
                    Traffic Camera
                  </span>
                  {camera.highway && (
                    <span className="text-[10px] font-semibold text-slate-500">{camera.highway}</span>
                  )}
                </div>
                <h3 className="font-bold text-sm text-slate-900 mb-1">{camera.name}</h3>
                <p className="text-xs text-slate-600 mb-2">
                  {camera.description}
                  {camera.direction ? ` (${camera.direction})` : ''}
                </p>
                {(camera.offline || camera.underMaintenance) && (
                  <p className="text-[11px] font-medium text-amber-700 bg-amber-50 px-2 py-1 rounded mb-2">
                    {camera.underMaintenance ? 'Camera under maintenance' : 'Feed currently offline'}
                  </p>
                )}
                {camera.imageUrl && !camera.offline && (
                  <img
                    src={camera.imageUrl}
                    alt={camera.name}
                    loading="lazy"
                    className="w-full h-32 object-cover rounded mb-2 bg-slate-100"
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).style.display = 'none';
                    }}
                  />
                )}
                <button
                  type="button"
                  onClick={() => onNavigate(camera.latitude, camera.longitude)}
                  className="w-full min-h-[40px] bg-blue-600 text-white py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-blue-700 active:scale-[0.98] transition-all"
                >
                  <Navigation size={13} /> Navigate Here
                </button>
              </div>
            </Popup>
          </Marker>
        );
      })}

      {speedBuckets.map((bucket) => {
        if (bucket.items.length > 1) {
          return (
            <Marker
              key={`sc-${bucket.key}`}
              position={[bucket.latitude, bucket.longitude]}
              icon={getClusterIcon(bucket.items.length, 'speed')}
              eventHandlers={{ click: () => zoomToCluster(bucket.latitude, bucket.longitude) }}
            />
          );
        }
        const camera = bucket.items[0];
        return (
          <Marker
            key={camera.id}
            position={[camera.latitude, camera.longitude]}
            icon={speedCameraIcon}
          >
            <Popup>
              <div className="p-1 max-w-xs min-w-[200px]">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wide bg-red-100 text-red-700">
                    Speed Camera
                  </span>
                  {camera.highway && (
                    <span className="text-[10px] font-semibold text-slate-500">{camera.highway}</span>
                  )}
                </div>
                <h3 className="font-bold text-sm text-slate-900 mb-1">{camera.name}</h3>
                <p className="text-xs text-slate-600 mb-2">{camera.description}</p>
                <button
                  type="button"
                  onClick={() => onNavigate(camera.latitude, camera.longitude)}
                  className="w-full min-h-[40px] bg-blue-600 text-white py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-blue-700 active:scale-[0.98] transition-all"
                >
                  <Navigation size={13} /> Navigate Here
                </button>
              </div>
            </Popup>
          </Marker>
        );
      })}

      {incidentBuckets.map((bucket) => {
        if (bucket.items.length > 1) {
          return (
            <Marker
              key={`inc-${bucket.key}`}
              position={[bucket.latitude, bucket.longitude]}
              icon={getClusterIcon(bucket.items.length, 'incident')}
              eventHandlers={{ click: () => zoomToCluster(bucket.latitude, bucket.longitude) }}
            />
          );
        }
        const incident = bucket.items[0];
        return (
          <Marker
            key={incident.id}
            position={[incident.latitude, incident.longitude]}
            icon={incident.type === 'roadworks' ? roadworksIcon : incidentIcon}
          >
            <Popup>
              <div className="p-1 max-w-xs">
                <div className="flex items-center gap-2 mb-1">
                  {incident.type === 'roadworks' ? <Construction size={16} className="text-yellow-600" /> : <AlertTriangle size={16} className="text-orange-600" />}
                  <h3 className="font-bold text-sm">{incident.name}</h3>
                </div>
                <p className="text-xs text-slate-600 mb-2">{incident.description}</p>
                <div className="flex items-center gap-2 mb-2">
                  <span className={cn(
                    "text-[10px] font-bold px-2 py-0.5 rounded-full uppercase",
                    incident.impact === 'high' ? "bg-red-100 text-red-600" : "bg-orange-100 text-orange-600"
                  )}>
                    {incident.impact} Impact
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(incident.latitude, incident.longitude)}
                  className="w-full min-h-[40px] bg-blue-600 text-white py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-blue-700 active:scale-[0.98] transition-all"
                >
                  <Navigation size={13} /> Navigate Here
                </button>
              </div>
            </Popup>
          </Marker>
        );
      })}
    </>
  );
});

export interface MapLaunchPayload extends MapLaunchOptions {
  nonce?: number;
}

interface NZMapProps {
  cameras?: NZTACamera[];
  incidents?: NZTAIncident[];
  launchConfig?: MapLaunchPayload | null;
  onBackHome?: () => void;
}

export default function NZMap({
  cameras: propCameras,
  incidents: propIncidents,
  launchConfig,
  onBackHome,
}: NZMapProps = {}) {
  const hasExternalData = propCameras !== undefined && propIncidents !== undefined;
  const initialData = useMemo(
    () => (hasExternalData ? { cameras: [], incidents: [] } : getInitialNZTAData()),
    [hasExternalData]
  );
  const [internalCameras, setInternalCameras] = useState<NZTACamera[]>(initialData.cameras);
  const [internalIncidents, setInternalIncidents] = useState<NZTAIncident[]>(initialData.incidents);
  const cameras = propCameras ?? internalCameras;
  const incidents = propIncidents ?? internalIncidents;

  const [userLocation, setUserLocation] = useState<L.LatLng | null>(null);
  const [routeOrigin, setRouteOrigin] = useState<L.LatLng | null>(null);
  const [destination, setDestination] = useState<L.LatLng | null>(null);
  const [searchQuery, setSearchQuery] = useState(launchConfig?.searchQuery ?? '');
  const [isSearching, setIsSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<string | null>(null);
  const [groundingLinks, setGroundingLinks] = useState<any[]>([]);
  const [showNav, setShowNav] = useState(false);
  const [routes, setRoutes] = useState<any[]>([]);
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [activeAlert, setActiveAlert] = useState<NZTAIncident | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [showCameraGallery, setShowCameraGallery] = useState(Boolean(launchConfig?.openGallery));
  const [cameraFilter, setCameraFilter] = useState<'all' | 'traffic' | 'speed'>('all');
  const [gallerySearch, setGallerySearch] = useState('');
  const [visibleGalleryCount, setVisibleGalleryCount] = useState(24);
  const [isLayerPanelOpen, setIsLayerPanelOpen] = useState(true);
  const [showTrafficCameras, setShowTrafficCameras] = useState(launchConfig?.layers?.traffic ?? true);
  const [showSpeedCameras, setShowSpeedCameras] = useState(launchConfig?.layers?.speed ?? true);
  const [showIncidents, setShowIncidents] = useState(launchConfig?.layers?.incidents ?? true);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const trafficCameraCount = useMemo(() => cameras.filter((c) => c.type === 'traffic').length, [cameras]);
  const speedCameraCount = useMemo(() => cameras.filter((c) => c.type === 'speed').length, [cameras]);

  const filteredGalleryCameras = useMemo(() => {
    const q = gallerySearch.trim().toLowerCase();
    return cameras.filter((c) => {
      if (cameraFilter !== 'all' && c.type !== cameraFilter) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        (c.region && c.region.toLowerCase().includes(q)) ||
        (c.highway && c.highway.toLowerCase().includes(q)) ||
        c.description.toLowerCase().includes(q)
      );
    });
  }, [cameras, cameraFilter, gallerySearch]);

  const mapRef = useRef<L.Map | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const gallerySentinelRef = useRef<HTMLDivElement | null>(null);

  const showNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
  }, []);

  useEffect(() => {
    setVisibleGalleryCount(24);
  }, [cameraFilter, gallerySearch, showCameraGallery]);

  useEffect(() => {
    if (!showCameraGallery || !gallerySentinelRef.current) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleGalleryCount((prev) => prev + 24);
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(gallerySentinelRef.current);
    return () => observer.disconnect();
  }, [showCameraGallery, filteredGalleryCameras.length]);

  useEffect(() => {
    if (!statusNotice) return;
    const timer = setTimeout(() => setStatusNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [statusNotice]);

  useEffect(() => {
    let active = true;
    if (!hasExternalData) {
      const loadData = async () => {
        const { cameras: nextCameras, incidents: nextIncidents } = await fetchNZTAData();
        if (!active) return;
        setInternalCameras(nextCameras);
        setInternalIncidents(nextIncidents);
      };
      loadData();
    }

    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const loc = new L.LatLng(pos.coords.latitude, pos.coords.longitude);
          setUserLocation(loc);
        },
        (err) => {
          console.warn("Geolocation unavailable:", formatGeolocationError(err));
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );
    }
    return () => {
      active = false;
    };
  }, [hasExternalData]);

  // Live Location Tracking for Navigation
  useEffect(() => {
    if (isNavigating && 'geolocation' in navigator) {
      const id = navigator.geolocation.watchPosition(
        (pos) => {
          const newLoc = new L.LatLng(pos.coords.latitude, pos.coords.longitude);
          setUserLocation(newLoc);
          setRouteOrigin(newLoc);

          if (mapRef.current) {
            mapRef.current.setView(newLoc, 17, { animate: true });
          }
        },
        (err) => {
          console.warn("WatchPosition unavailable:", formatGeolocationError(err));
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
      );
      watchIdRef.current = id;
    }

    return () => {
      if (watchIdRef.current !== null && 'geolocation' in navigator) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
    };
  }, [isNavigating]);

  // Proximity Alerts Logic
  useEffect(() => {
    if (!notificationsEnabled || !userLocation || incidents.length === 0) return;

    const checkProximity = () => {
      const PROXIMITY_RADIUS = 5000; // 5km

      const nearbyIncident = incidents.find(incident => {
        const dist = userLocation.distanceTo(L.latLng(incident.latitude, incident.longitude));
        return dist < PROXIMITY_RADIUS;
      });

      if (nearbyIncident && (!activeAlert || activeAlert.id !== nearbyIncident.id)) {
        setActiveAlert(nearbyIncident);
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification(`Traffic Alert: ${nearbyIncident.name}`, {
              body: nearbyIncident.description
            });
          }
        } catch (err) {
          console.warn("Browser notification unavailable:", err);
        }
      }
    };

    const interval = setInterval(checkProximity, 10000);
    return () => clearInterval(interval);
  }, [notificationsEnabled, userLocation, incidents, activeAlert]);

  const runSearch = useCallback(async (query: string) => {
    const trimmed = query.trim();
    if (!trimmed) return;

    setIsSearching(true);
    try {
      const { getMapGrounding } = await import('../lib/gemini');
      const result = await getMapGrounding(
        `Find locations and traffic info for: ${trimmed} in New Zealand. If it's a specific place, give me coordinates if possible.`,
        userLocation ? { latitude: userLocation.lat, longitude: userLocation.lng } : undefined
      );
      setSearchResult(result.text || "No details found for that search.");
      setGroundingLinks(result.groundingChunks);
    } catch (error) {
      console.warn("Search error:", error);
      setSearchResult("Search is currently unavailable. Please try again later.");
      setGroundingLinks([]);
    } finally {
      setIsSearching(false);
    }
  }, [userLocation]);

  const appliedLaunchNonceRef = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!launchConfig) return;
    if (launchConfig.nonce !== undefined && appliedLaunchNonceRef.current === launchConfig.nonce) {
      return;
    }
    appliedLaunchNonceRef.current = launchConfig.nonce;

    if (launchConfig.center && mapRef.current) {
      mapRef.current.setView(launchConfig.center, launchConfig.zoom ?? 12, { animate: true });
    }
    if (launchConfig.layers) {
      setShowTrafficCameras(launchConfig.layers.traffic);
      setShowSpeedCameras(launchConfig.layers.speed);
      setShowIncidents(launchConfig.layers.incidents);
    }
    if (launchConfig.openGallery) {
      setShowCameraGallery(true);
    }
    if (launchConfig.searchQuery) {
      setSearchQuery(launchConfig.searchQuery);
      runSearch(launchConfig.searchQuery);
    }
  }, [launchConfig, runSearch]);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSearch(searchQuery);
  };

  const startNavigation = useCallback((lat: number, lng: number) => {
    const dest = new L.LatLng(lat, lng);
    let origin = userLocation;

    if (!origin) {
      const center = mapRef.current?.getCenter();
      if (center && center.lat < -34 && center.lat > -48 && center.lng > 165 && center.lng < 179) {
        origin = center;
      } else {
        origin = DEFAULT_NZ_ORIGIN;
      }
      showNotice("GPS unavailable — routing from current map view.");
    }

    setRouteOrigin(origin);
    setDestination(dest);
    setShowNav(true);
    setIsNavigating(false);
  }, [userLocation, showNotice]);

  const startLiveNav = () => {
    if (routes.length > 0) {
      setIsNavigating(true);
      setShowNav(false);
      setCurrentStepIndex(0);
      const focusPoint = userLocation || routeOrigin;
      if (mapRef.current && focusPoint) {
        mapRef.current.setView(focusPoint, 16, { animate: true });
      }
    }
  };

  const stopLiveNav = () => {
    setIsNavigating(false);
    setDestination(null);
    setRouteOrigin(null);
    setRoutes([]);
    if (mapRef.current) {
      mapRef.current.setZoom(13);
    }
  };

  const jumpToCamera = (camera: NZTACamera) => {
    if (mapRef.current) {
      mapRef.current.setView([camera.latitude, camera.longitude], 15, { animate: true });
      setShowCameraGallery(false);
    }
  };

  const handleLocateMe = () => {
    if (userLocation && mapRef.current) {
      mapRef.current.setView(userLocation, 14, { animate: true });
      return;
    }
    if ('geolocation' in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const loc = new L.LatLng(pos.coords.latitude, pos.coords.longitude);
          setUserLocation(loc);
          mapRef.current?.setView(loc, 14, { animate: true });
        },
        (err) => {
          console.warn("Locate me unavailable:", formatGeolocationError(err));
          mapRef.current?.setView(DEFAULT_NZ_ORIGIN, 12, { animate: true });
          showNotice("Location access unavailable — centered on Auckland.");
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );
    } else {
      mapRef.current?.setView(DEFAULT_NZ_ORIGIN, 12, { animate: true });
      showNotice("Geolocation not supported — centered on Auckland.");
    }
  };

  const toggleNotifications = () => {
    if (!notificationsEnabled) {
      try {
        if (typeof Notification !== 'undefined' && typeof Notification.requestPermission === 'function') {
          Notification.requestPermission()
            .then(permission => {
              setNotificationsEnabled(true);
              if (permission !== 'granted') {
                showNotice("In-app proximity alerts enabled.");
              }
            })
            .catch(() => {
              setNotificationsEnabled(true);
              showNotice("In-app proximity alerts enabled.");
            });
        } else {
          setNotificationsEnabled(true);
        }
      } catch {
        setNotificationsEnabled(true);
      }
    } else {
      setNotificationsEnabled(false);
    }
  };

  return (
    <div className="relative h-[100dvh] w-full bg-slate-900 overflow-hidden font-sans">
      {/* Map Container */}
      <MapContainer
        center={launchConfig?.center ?? [-40.9006, 174.886]} // Center of NZ or launch focus
        zoom={launchConfig?.zoom ?? 6}
        className="h-full w-full z-0"
        zoomControl={false}
        ref={mapRef}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />

        {userLocation && (
          <Marker position={userLocation} icon={userIcon}>
            <Popup>You are here</Popup>
          </Marker>
        )}

        <MapDataLayers
          cameras={cameras}
          incidents={incidents}
          showTrafficCameras={showTrafficCameras}
          showSpeedCameras={showSpeedCameras}
          showIncidents={showIncidents}
          onNavigate={startNavigation}
        />

        <RoutingMachine
          start={routeOrigin}
          end={destination}
          onRoutesFound={setRoutes}
          onRoutingError={(msg) => {
            showNotice(msg);
            setShowNav(false);
            setDestination(null);
            setRouteOrigin(null);
          }}
        />
      </MapContainer>

      {/* Overlay UI */}
      <div className="absolute top-0 left-0 w-full p-3 md:p-4 z-10 pointer-events-none">
        <div className="max-w-xl mx-auto md:mx-0 md:max-w-md pointer-events-auto">
          {/* Top Bar */}
          <div className="flex items-center gap-2 mb-3">
            {onBackHome && (
              <button
                type="button"
                onClick={onBackHome}
                aria-label="Back to Home"
                title="Home"
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-2xl bg-white/95 text-slate-700 hover:text-blue-600 shadow-xl backdrop-blur-md transition-all active:scale-95 shrink-0"
              >
                <Home size={20} />
              </button>
            )}
            <form onSubmit={handleSearch} className="relative flex-1">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search NZ places or traffic..."
                className="w-full min-h-[44px] bg-white/95 backdrop-blur-md shadow-xl rounded-2xl py-2.5 pl-11 pr-10 text-base md:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 transition-all"
              />
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={18} />
              {isSearching ? (
                <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
                  <div className="animate-spin rounded-full h-4 w-4 border-2 border-blue-500 border-t-transparent"></div>
                </div>
              ) : searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center text-slate-400 hover:text-slate-600 rounded-xl"
                >
                  <X size={16} />
                </button>
              ) : null}
            </form>
            <button
              type="button"
              onClick={toggleNotifications}
              aria-label={notificationsEnabled ? "Disable proximity alerts" : "Enable proximity alerts"}
              title={notificationsEnabled ? "Alerts enabled" : "Enable alerts"}
              className={cn(
                "min-w-[44px] min-h-[44px] flex items-center justify-center rounded-2xl shadow-xl backdrop-blur-md transition-all active:scale-95 shrink-0",
                notificationsEnabled ? "bg-blue-600 text-white" : "bg-white/95 text-slate-500 hover:text-slate-700"
              )}
            >
              {notificationsEnabled ? <Bell size={20} /> : <BellOff size={20} />}
            </button>
            <button
              type="button"
              onClick={() => setShowCameraGallery(true)}
              aria-label="Open camera gallery"
              title="Open camera gallery"
              className="hidden md:flex min-w-[44px] min-h-[44px] items-center justify-center bg-white/95 text-slate-600 hover:text-slate-900 rounded-2xl shadow-xl backdrop-blur-md transition-all active:scale-95 shrink-0"
            >
              <Camera size={20} />
            </button>
          </div>

          {/* Status Notice Banner */}
          <AnimatePresence>
            {statusNotice && (
              <motion.div
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                className="bg-slate-900/90 text-white text-xs font-medium rounded-xl shadow-lg px-4 py-2.5 mb-3 flex items-center justify-between gap-2 backdrop-blur"
              >
                <span>{statusNotice}</span>
                <button
                  onClick={() => setStatusNotice(null)}
                  className="text-slate-300 hover:text-white"
                  aria-label="Dismiss notice"
                >
                  <X size={14} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Alert Banner */}
          <AnimatePresence>
            {activeAlert && (
              <motion.div
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                className="bg-orange-600 text-white rounded-2xl shadow-2xl p-4 mb-4 flex gap-4 items-center"
              >
                <div className="bg-white/20 p-2 rounded-xl">
                  <AlertTriangle size={24} />
                </div>
                <div className="flex-1">
                  <h4 className="font-bold text-sm">Nearby Alert</h4>
                  <p className="text-xs opacity-90 line-clamp-1">{activeAlert.name}</p>
                </div>
                <button
                  onClick={() => setActiveAlert(null)}
                  className="p-1 hover:bg-white/10 rounded-lg"
                >
                  <X size={18} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Search Results / Grounding */}
          <AnimatePresence>
            {searchResult && (
              <motion.div
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                className="bg-white/95 backdrop-blur rounded-2xl shadow-2xl p-4 mb-4 max-h-[40vh] overflow-y-auto"
              >
                <div className="flex justify-between items-start mb-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <Info size={12} /> AI Traffic Insights
                  </h3>
                  <button onClick={() => setSearchResult(null)} className="text-slate-400 hover:text-slate-600">
                    <X size={16} />
                  </button>
                </div>
                <div className="text-sm text-slate-700 leading-relaxed mb-3 whitespace-pre-wrap">
                  {searchResult}
                </div>
                {groundingLinks.length > 0 && (
                  <div className="border-t pt-2">
                    <p className="text-[10px] font-bold text-slate-400 mb-1">SOURCES</p>
                    <div className="flex flex-wrap gap-2">
                      {groundingLinks.map((chunk, idx) => (
                        chunk.maps && (
                          <a
                            key={idx}
                            href={chunk.maps.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] bg-slate-100 px-2 py-1 rounded-full text-blue-600 hover:bg-blue-50 transition-colors"
                          >
                            {chunk.maps.title || 'View on Google Maps'}
                          </a>
                        )
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Navigation Bottom Sheet */}
      <AnimatePresence>
        {showNav && routes.length > 0 && (
          <motion.div
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            className="absolute bottom-0 inset-x-0 md:left-4 md:bottom-4 md:right-auto md:w-[400px] bg-white/95 backdrop-blur-md rounded-t-3xl md:rounded-3xl shadow-[0_-10px_40px_rgba(0,0,0,0.12)] z-20 px-5 pt-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] pointer-events-auto"
          >
            <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mb-3 md:hidden" />
            <div className="max-w-md mx-auto">
              <div className="flex justify-between items-center mb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">Route Overview</h2>
                  <p className="text-sm text-slate-500 tabular-nums">
                    {Math.round(routes[0].summary.totalDistance / 1000)} km · {Math.round(routes[0].summary.totalTime / 60)} mins
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => { setShowNav(false); setDestination(null); setRouteOrigin(null); setRoutes([]); }}
                  aria-label="Close navigation"
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-100 rounded-full text-slate-500 hover:bg-slate-200"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="space-y-3.5 max-h-[32dvh] overflow-y-auto pr-2 custom-scrollbar">
                {routes[0].instructions.map((step: any, idx: number) => (
                  <div key={idx} className="flex gap-3.5 items-start">
                    <div className="mt-0.5 p-2 bg-blue-50 rounded-xl text-blue-600 shrink-0">
                      <Navigation2 size={16} className={cn(step.type === 'TurnRight' && 'rotate-90', step.type === 'TurnLeft' && '-rotate-90')} />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-slate-800">{step.text}</p>
                      <p className="text-xs text-slate-400 tabular-nums">{Math.round(step.distance)} meters</p>
                    </div>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={startLiveNav}
                className="w-full mt-5 min-h-[48px] bg-blue-600 text-white py-3.5 rounded-2xl font-bold shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
              >
                <Navigation size={18} /> Start Turn-by-Turn
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Live Navigation Overlay */}
      <AnimatePresence>
        {isNavigating && routes.length > 0 && (
          <motion.div
            initial={{ y: -100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -100, opacity: 0 }}
            className="absolute top-0 left-0 w-full z-30 p-3 md:p-4 pointer-events-none"
          >
            <div className="max-w-md mx-auto md:mx-0 pointer-events-auto">
              {/* Current Instruction Card */}
              <div className="bg-blue-600 text-white rounded-2xl shadow-2xl p-4 md:p-5 flex items-center gap-4">
                <div className="bg-white/20 p-3 rounded-2xl shrink-0">
                  <Navigation2
                    size={28}
                    className={cn(
                      routes[0].instructions[currentStepIndex]?.type === 'TurnRight' && 'rotate-90',
                      routes[0].instructions[currentStepIndex]?.type === 'TurnLeft' && '-rotate-90'
                    )}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-lg md:text-xl font-bold leading-tight">
                    {routes[0].instructions[currentStepIndex]?.text || "Follow the route"}
                  </p>
                  <p className="text-blue-100 text-sm font-medium mt-1 tabular-nums">
                    In {Math.round(routes[0].instructions[currentStepIndex]?.distance || 0)} meters
                  </p>
                </div>
              </div>

              {/* Navigation Stats Bar */}
              <div className="mt-2.5 flex gap-2">
                <div className="flex-1 bg-white/95 backdrop-blur-md shadow-xl rounded-xl p-3 flex justify-around items-center">
                  <div className="text-center">
                    <p className="text-[11px] font-semibold text-slate-400">Distance</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {Math.round(routes[0].summary.totalDistance / 1000)} km
                    </p>
                  </div>
                  <div className="w-px h-6 bg-slate-200"></div>
                  <div className="text-center">
                    <p className="text-[11px] font-semibold text-slate-400">Time</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      {Math.round(routes[0].summary.totalTime / 60)} min
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={stopLiveNav}
                  aria-label="Stop navigation"
                  className="min-w-[48px] min-h-[48px] bg-red-500 text-white px-4 rounded-xl shadow-xl flex items-center justify-center active:scale-95 transition-transform"
                >
                  <X size={22} />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Camera Gallery: Bottom Sheet on Mobile, Side Drawer on Desktop */}
      <AnimatePresence>
        {showCameraGallery && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowCameraGallery(false)}
              className="absolute inset-0 bg-slate-900/45 backdrop-blur-sm z-40 pointer-events-auto"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 260 }}
              className="absolute bottom-0 inset-x-0 max-h-[85dvh] rounded-t-3xl md:top-0 md:right-0 md:bottom-0 md:left-auto md:max-h-none md:w-full md:max-w-md md:rounded-none bg-white shadow-2xl z-50 pointer-events-auto flex flex-col"
            >
              <div className="w-10 h-1.5 bg-slate-300 rounded-full mx-auto mt-3 mb-1 md:hidden shrink-0" />
              <div className="px-5 py-4 md:p-6 border-b border-slate-100 shrink-0">
                <div className="flex justify-between items-center gap-3">
                  <div>
                    <h2 className="text-lg md:text-xl font-bold text-slate-900">NZ Cameras</h2>
                    <p className="text-xs text-slate-500 font-medium mt-0.5 tabular-nums">
                      {trafficCameraCount} traffic · {speedCameraCount} speed
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowCameraGallery(false)}
                    aria-label="Close camera gallery"
                    className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-100 rounded-xl text-slate-500 hover:bg-slate-200 transition-colors"
                  >
                    <X size={20} />
                  </button>
                </div>
                <div className="mt-3 relative">
                  <input
                    type="text"
                    value={gallerySearch}
                    onChange={(e) => setGallerySearch(e.target.value)}
                    placeholder="Filter by road, suburb, or region..."
                    className="w-full min-h-[40px] bg-slate-100 rounded-xl py-2 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" size={15} />
                  {gallerySearch && (
                    <button
                      type="button"
                      onClick={() => setGallerySearch('')}
                      aria-label="Clear filter"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
                <div className="mt-2.5 grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
                  {(['all', 'traffic', 'speed'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setCameraFilter(tab)}
                      className={cn(
                        "min-h-[38px] py-1.5 text-xs font-semibold rounded-lg capitalize transition-colors whitespace-nowrap",
                        cameraFilter === tab ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"
                      )}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-3.5 custom-scrollbar">
                {filteredGalleryCameras.length === 0 ? (
                  <div className="text-center py-12">
                    <div className="bg-slate-50 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
                      <Camera size={32} className="text-slate-300" />
                    </div>
                    <p className="text-slate-500 font-medium">No cameras found</p>
                  </div>
                ) : (
                  <>
                    {filteredGalleryCameras.slice(0, visibleGalleryCount).map((camera) => (
                    <div
                      key={camera.id}
                      onClick={() => jumpToCamera(camera)}
                      className="group bg-slate-50 rounded-2xl overflow-hidden border border-slate-200/70 hover:border-blue-300 hover:shadow-md transition-all cursor-pointer active:scale-[0.99]"
                    >
                      {camera.imageUrl && !camera.offline ? (
                        <div className="relative h-40 w-full bg-slate-200">
                          <img
                            src={camera.imageUrl}
                            alt={camera.name}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        </div>
                      ) : (
                        <div className={cn(
                          "h-14 w-full flex items-center justify-between px-4",
                          camera.type === 'speed' ? "bg-red-50 text-red-700" : "bg-slate-100 text-slate-500"
                        )}>
                          <div className="flex items-center gap-2 text-xs font-semibold">
                            {camera.type === 'speed' ? <Gauge size={16} /> : <Camera size={16} />}
                            <span>{camera.type === 'speed' ? 'Speed / Safety Camera' : camera.offline ? 'Feed Offline' : 'Camera Feed'}</span>
                          </div>
                          {camera.highway && (
                            <span className="text-xs font-semibold">{camera.highway}</span>
                          )}
                        </div>
                      )}
                      <div className="p-4">
                        <div className="flex items-baseline justify-between gap-2">
                          <h3 className="font-bold text-slate-900 group-hover:text-blue-600 transition-colors line-clamp-1">
                            {camera.name}
                          </h3>
                          <span className="text-xs text-slate-400 shrink-0">
                            {[camera.highway, camera.region].filter(Boolean).join(' · ')}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1 line-clamp-2">
                          {camera.description}
                        </p>
                        <div className="mt-2.5 flex items-center gap-2 text-xs font-medium text-blue-600">
                          <MapPin size={13} />
                          <span>View on map</span>
                          {camera.imageUrl && !camera.offline && (
                            <>
                              <span aria-hidden="true" className="text-slate-300">·</span>
                              <span className="text-slate-500">Live snapshot</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                    {visibleGalleryCount < filteredGalleryCameras.length && (
                      <div ref={gallerySentinelRef} className="py-3 text-center">
                        <button
                          type="button"
                          onClick={() => setVisibleGalleryCount((prev) => prev + 24)}
                          className="text-xs font-semibold text-blue-600 hover:text-blue-700 py-2 px-4"
                        >
                          Load more ({filteredGalleryCameras.length - visibleGalleryCount} remaining)
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Mobile-First Thumb Control Dock (bottom) */}
      {!showNav && !isNavigating && (
        <div className="md:hidden absolute inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 flex flex-col gap-2.5 pointer-events-none">
          <div className="self-end flex flex-col gap-2 pointer-events-auto">
            <button
              type="button"
              onClick={handleLocateMe}
              title="Center on my location"
              aria-label="Center on my location"
              className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-white/95 backdrop-blur-md shadow-xl rounded-2xl text-slate-700 hover:bg-slate-50 active:scale-95 transition-all"
            >
              <MapPin size={20} />
            </button>
          </div>

          <div className="pointer-events-auto bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 p-1.5 grid grid-cols-4 gap-1">
            <button
              type="button"
              aria-pressed={showTrafficCameras}
              onClick={() => setShowTrafficCameras((prev) => !prev)}
              className={cn(
                "min-h-[50px] flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-xl transition-all active:scale-95",
                showTrafficCameras
                  ? "bg-blue-50 text-blue-700"
                  : "text-slate-400 hover:bg-slate-50"
              )}
            >
              <Camera size={18} />
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap">Traffic</span>
              <span className="text-[10px] font-bold tabular-nums opacity-80 leading-none">{trafficCameraCount}</span>
            </button>

            <button
              type="button"
              aria-pressed={showSpeedCameras}
              onClick={() => setShowSpeedCameras((prev) => !prev)}
              className={cn(
                "min-h-[50px] flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-xl transition-all active:scale-95",
                showSpeedCameras
                  ? "bg-red-50 text-red-700"
                  : "text-slate-400 hover:bg-slate-50"
              )}
            >
              <Gauge size={18} />
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap">Speed</span>
              <span className="text-[10px] font-bold tabular-nums opacity-80 leading-none">{speedCameraCount}</span>
            </button>

            <button
              type="button"
              aria-pressed={showIncidents}
              onClick={() => setShowIncidents((prev) => !prev)}
              className={cn(
                "min-h-[50px] flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-xl transition-all active:scale-95",
                showIncidents
                  ? "bg-orange-50 text-orange-700"
                  : "text-slate-400 hover:bg-slate-50"
              )}
            >
              <AlertTriangle size={18} />
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap">Incidents</span>
              <span className="text-[10px] font-bold tabular-nums opacity-80 leading-none">{incidents.length}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowCameraGallery(true)}
              className="min-h-[50px] flex flex-col items-center justify-center gap-0.5 px-1 py-1.5 rounded-xl text-slate-700 hover:bg-slate-100 transition-all active:scale-95"
            >
              <Navigation size={18} />
              <span className="text-[11px] font-semibold leading-none whitespace-nowrap">Cameras</span>
              <span className="text-[10px] font-bold tabular-nums text-slate-400 leading-none">{cameras.length}</span>
            </button>
          </div>
        </div>
      )}

      {/* Desktop Floating Layer Visibility Control Panel */}
      {!showNav && (
        <div className="hidden md:block absolute left-4 bottom-6 z-10 pointer-events-auto">
          <div className="bg-white/95 backdrop-blur-md rounded-2xl shadow-2xl border border-slate-200/80 overflow-hidden w-64">
            <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-slate-100">
              <button
                type="button"
                onClick={() => setIsLayerPanelOpen((prev) => !prev)}
                className="flex items-center gap-2 text-left flex-1 min-h-[28px]"
                aria-expanded={isLayerPanelOpen}
              >
                <Layers size={15} className="text-slate-600" />
                <span className="text-xs font-bold tracking-wide text-slate-700">
                  Map Layers
                </span>
                <ChevronDown
                  size={14}
                  className={cn(
                    "text-slate-400 transition-transform ml-auto",
                    !isLayerPanelOpen && "-rotate-90"
                  )}
                />
              </button>
              {(!showTrafficCameras || !showSpeedCameras || !showIncidents) && (
                <button
                  type="button"
                  onClick={() => {
                    setShowTrafficCameras(true);
                    setShowSpeedCameras(true);
                    setShowIncidents(true);
                  }}
                  className="ml-2 text-[11px] font-bold text-blue-600 hover:text-blue-700 whitespace-nowrap"
                >
                  Show all
                </button>
              )}
            </div>

            <AnimatePresence initial={false}>
              {isLayerPanelOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  className="p-2 space-y-1.5"
                >
                  <button
                    type="button"
                    aria-pressed={showTrafficCameras}
                    onClick={() => setShowTrafficCameras((prev) => !prev)}
                    className={cn(
                      "w-full min-h-[44px] flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold transition-all border",
                      showTrafficCameras
                        ? "bg-blue-50/90 border-blue-200 text-slate-900 shadow-xs"
                        : "bg-slate-50 border-transparent text-slate-400 hover:bg-slate-100"
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className={cn(
                        "p-1.5 rounded-lg transition-colors",
                        showTrafficCameras ? "bg-blue-600 text-white" : "bg-slate-200 text-slate-400"
                      )}>
                        <Camera size={13} />
                      </span>
                      <span>Traffic Cameras</span>
                    </span>
                    <span className={cn(
                      "text-xs font-bold tabular-nums",
                      showTrafficCameras ? "text-blue-700" : "text-slate-400"
                    )}>
                      {trafficCameraCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={showSpeedCameras}
                    onClick={() => setShowSpeedCameras((prev) => !prev)}
                    className={cn(
                      "w-full min-h-[44px] flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold transition-all border",
                      showSpeedCameras
                        ? "bg-red-50/90 border-red-200 text-slate-900 shadow-xs"
                        : "bg-slate-50 border-transparent text-slate-400 hover:bg-slate-100"
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className={cn(
                        "p-1.5 rounded-lg transition-colors",
                        showSpeedCameras ? "bg-red-600 text-white" : "bg-slate-200 text-slate-400"
                      )}>
                        <Gauge size={13} />
                      </span>
                      <span>Speed Cameras</span>
                    </span>
                    <span className={cn(
                      "text-xs font-bold tabular-nums",
                      showSpeedCameras ? "text-red-700" : "text-slate-400"
                    )}>
                      {speedCameraCount}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-pressed={showIncidents}
                    onClick={() => setShowIncidents((prev) => !prev)}
                    className={cn(
                      "w-full min-h-[44px] flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-semibold transition-all border",
                      showIncidents
                        ? "bg-orange-50/90 border-orange-200 text-slate-900 shadow-xs"
                        : "bg-slate-50 border-transparent text-slate-400 hover:bg-slate-100"
                    )}
                  >
                    <span className="flex items-center gap-2.5">
                      <span className={cn(
                        "p-1.5 rounded-lg transition-colors",
                        showIncidents ? "bg-orange-600 text-white" : "bg-slate-200 text-slate-400"
                      )}>
                        <AlertTriangle size={13} />
                      </span>
                      <span>Incidents</span>
                    </span>
                    <span className={cn(
                      "text-xs font-bold tabular-nums",
                      showIncidents ? "text-orange-700" : "text-slate-400"
                    )}>
                      {incidents.length}
                    </span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      )}

      {/* Desktop Floating Action Buttons */}
      <div className="hidden md:flex absolute right-4 bottom-6 flex-col items-end gap-3 z-10">
        <button
          type="button"
          onClick={handleLocateMe}
          title="Center on my location"
          aria-label="Center on my location"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center p-3 bg-white shadow-lg rounded-full text-slate-700 hover:bg-slate-50 active:scale-90 transition-all"
        >
          <MapPin size={22} />
        </button>
      </div>

      <style>{`
        .custom-scrollbar::-webkit-scrollbar {
          width: 4px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: #e2e8f0;
          border-radius: 10px;
        }
        .leaflet-routing-container {
          display: none;
        }
      `}</style>
    </div>
  );
}
