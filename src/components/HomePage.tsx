import React, { useMemo, useState } from 'react';
import { Camera, Gauge, AlertTriangle, MapPin, Navigation, Search, ArrowRight, Construction } from 'lucide-react';
import type { NZTACamera, NZTAIncident } from '../services/nzta';
import heroImage from '../assets/images/nz_highway_hero_1796810542766.jpg';

export interface MapLaunchOptions {
  center?: [number, number];
  zoom?: number;
  layers?: {
    traffic: boolean;
    speed: boolean;
    incidents: boolean;
  };
  openGallery?: boolean;
  searchQuery?: string;
}

interface HomePageProps {
  cameras: NZTACamera[];
  incidents: NZTAIncident[];
  onOpenMap: (options?: MapLaunchOptions) => void;
}

interface RegionPreset {
  name: string;
  highway: string;
  center: [number, number];
  zoom: number;
  radiusDeg: number;
}

const NZ_REGIONS: RegionPreset[] = [
  { name: 'Auckland', highway: 'SH1 · SH16 · SH20', center: [-36.8485, 174.7633], zoom: 12, radiusDeg: 0.45 },
  { name: 'Wellington', highway: 'SH1 · SH2 · SH59', center: [-41.2865, 174.7762], zoom: 12, radiusDeg: 0.35 },
  { name: 'Christchurch', highway: 'SH1 · SH73 · SH74', center: [-43.5321, 172.6362], zoom: 12, radiusDeg: 0.4 },
  { name: 'Hamilton', highway: 'SH1 · SH3 · SH26', center: [-37.787, 175.2793], zoom: 12, radiusDeg: 0.35 },
  { name: 'Tauranga', highway: 'SH2 · SH29 · SH36', center: [-37.6878, 176.1651], zoom: 12, radiusDeg: 0.35 },
  { name: 'Dunedin', highway: 'SH1 · SH88', center: [-45.8788, 170.5028], zoom: 12, radiusDeg: 0.35 }
];

export default function HomePage({ cameras, incidents, onOpenMap }: HomePageProps) {
  const [quickQuery, setQuickQuery] = useState('');

  const trafficCameras = useMemo(
    () => cameras.filter((c) => c.type === 'traffic'),
    [cameras]
  );
  const speedCameras = useMemo(
    () => cameras.filter((c) => c.type === 'speed'),
    [cameras]
  );

  const featuredCameras = useMemo(() => {
    const withFeeds = trafficCameras.filter((c) => c.imageUrl && !c.offline);
    const regionsSeen = new Set<string>();
    const picked: NZTACamera[] = [];

    for (const cam of withFeeds) {
      const regionKey = cam.region || cam.name;
      if (!regionsSeen.has(regionKey)) {
        regionsSeen.add(regionKey);
        picked.push(cam);
      }
      if (picked.length >= 6) break;
    }
    if (picked.length < 6) {
      for (const cam of withFeeds) {
        if (!picked.some((p) => p.id === cam.id)) {
          picked.push(cam);
        }
        if (picked.length >= 6) break;
      }
    }
    return picked;
  }, [trafficCameras]);

  const highlightedIncidents = useMemo(() => {
    const rank = { high: 0, medium: 1, low: 2 };
    return [...incidents]
      .sort((a, b) => rank[a.impact] - rank[b.impact])
      .slice(0, 5);
  }, [incidents]);

  const regionStats = useMemo(() => {
    return NZ_REGIONS.map((region) => {
      const [rLat, rLng] = region.center;
      const nearbyCams = cameras.filter(
        (c) => Math.abs(c.latitude - rLat) <= region.radiusDeg && Math.abs(c.longitude - rLng) <= region.radiusDeg
      ).length;
      const nearbyIncidents = incidents.filter(
        (i) => Math.abs(i.latitude - rLat) <= region.radiusDeg && Math.abs(i.longitude - rLng) <= region.radiusDeg
      ).length;
      return { ...region, nearbyCams, nearbyIncidents };
    });
  }, [cameras, incidents]);

  const handleQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickQuery.trim();
    if (!trimmed) {
      onOpenMap();
      return;
    }
    const matchedRegion = NZ_REGIONS.find((r) =>
      r.name.toLowerCase().includes(trimmed.toLowerCase())
    );
    if (matchedRegion) {
      onOpenMap({ center: matchedRegion.center, zoom: matchedRegion.zoom });
      return;
    }
    onOpenMap({ searchQuery: trimmed });
  };

  return (
    <div className="h-[100dvh] w-full overflow-y-auto bg-slate-50 text-slate-900 font-sans">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            NZ Traffic Cameras Map
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <a href="#regions" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Regions
            </a>
            <a href="#cameras" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Live Cameras
            </a>
            <a href="#incidents" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Incidents
            </a>
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onOpenMap()}
              className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-blue-600 rounded-xl hover:bg-blue-700 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 flex items-center gap-2"
            >
              <Navigation size={15} />
              <span>Open Map</span>
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-24 md:py-10 space-y-12">
        {/* Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center space-y-5">
            <div className="space-y-3">
              <p className="text-xs font-semibold text-blue-600">
                Aotearoa New Zealand Highway Network
              </p>
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
                Live road cameras, speed zones, and highway alerts.
              </h1>
              <p className="text-base text-slate-600 leading-relaxed max-w-2xl">
                Check live NZTA camera snapshots, fixed safety camera locations, and active roadworks across the North and South Islands before you drive.
              </p>
            </div>

            <form onSubmit={handleQuickSearch} className="flex flex-col sm:flex-row gap-2.5 max-w-xl">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={quickQuery}
                  onChange={(e) => setQuickQuery(e.target.value)}
                  placeholder="Search a city, highway, or NZ place..."
                  className="w-full min-h-[48px] bg-white border border-slate-200 rounded-xl pl-11 pr-4 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
              </div>
              <button
                type="submit"
                className="min-h-[48px] px-5 py-2.5 bg-slate-900 text-white text-sm font-semibold rounded-xl hover:bg-slate-800 active:scale-[0.98] transition-all whitespace-nowrap shrink-0 flex items-center justify-center gap-2"
              >
                <span>Explore Map</span>
                <ArrowRight size={16} />
              </button>
            </form>

            {/* Quick Layer Shortcuts */}
            <div className="grid grid-cols-3 gap-2.5 max-w-xl pt-1">
              <button
                type="button"
                onClick={() => onOpenMap({ layers: { traffic: true, speed: false, incidents: false } })}
                className="min-h-[56px] p-3 bg-white border border-slate-200/90 rounded-xl text-left hover:border-blue-300 transition-colors active:scale-[0.99]"
              >
                <div className="flex items-center gap-2 text-blue-600 font-semibold text-xs">
                  <Camera size={15} />
                  <span>Traffic</span>
                </div>
                <p className="text-lg font-bold text-slate-900 mt-1 tabular-nums">{trafficCameras.length}</p>
              </button>

              <button
                type="button"
                onClick={() => onOpenMap({ layers: { traffic: false, speed: true, incidents: false } })}
                className="min-h-[56px] p-3 bg-white border border-slate-200/90 rounded-xl text-left hover:border-red-300 transition-colors active:scale-[0.99]"
              >
                <div className="flex items-center gap-2 text-red-600 font-semibold text-xs">
                  <Gauge size={15} />
                  <span>Speed</span>
                </div>
                <p className="text-lg font-bold text-slate-900 mt-1 tabular-nums">{speedCameras.length}</p>
              </button>

              <button
                type="button"
                onClick={() => onOpenMap({ layers: { traffic: false, speed: false, incidents: true } })}
                className="min-h-[56px] p-3 bg-white border border-slate-200/90 rounded-xl text-left hover:border-orange-300 transition-colors active:scale-[0.99]"
              >
                <div className="flex items-center gap-2 text-orange-600 font-semibold text-xs">
                  <AlertTriangle size={15} />
                  <span>Incidents</span>
                </div>
                <p className="text-lg font-bold text-slate-900 mt-1 tabular-nums">{incidents.length}</p>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative h-60 sm:h-72 lg:h-full min-h-[260px] rounded-2xl overflow-hidden bg-slate-900 shadow-lg">
              <img
                src={heroImage}
                alt="Auckland Harbour Bridge and coastal motorway at twilight"
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
              <div className="absolute bottom-0 inset-x-0 p-5 text-white">
                <p className="text-sm font-semibold">State Highway Coverage</p>
                <p className="text-xs text-slate-200 mt-1 tabular-nums">
                  {trafficCameras.length} live cameras · {speedCameras.length} speed cameras · {incidents.length} active events
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Quick Region Jump */}
        <section id="regions" className="space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Jump to a Region</h2>
              <p className="text-sm text-slate-500 mt-0.5">Open the live map centered on a major urban corridor.</p>
            </div>
            <button
              type="button"
              onClick={() => onOpenMap({ center: [-40.9006, 174.886], zoom: 6 })}
              className="text-sm font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
            >
              View all NZ
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {regionStats.map((region) => (
              <button
                key={region.name}
                type="button"
                onClick={() => onOpenMap({ center: region.center, zoom: region.zoom })}
                className="min-h-[88px] p-4 bg-white border border-slate-200/80 rounded-2xl text-left hover:border-blue-300 hover:shadow-sm active:scale-[0.98] transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-sm text-slate-900">{region.name}</span>
                    <MapPin size={14} className="text-blue-600 shrink-0" />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5 truncate">{region.highway}</p>
                </div>
                <p className="text-xs font-medium text-slate-600 mt-3 tabular-nums">
                  {region.nearbyCams} cams · {region.nearbyIncidents} events
                </p>
              </button>
            ))}
          </div>
        </section>

        {/* Featured Live Traffic Cameras */}
        <section id="cameras" className="space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Live Camera Snapshots</h2>
              <p className="text-sm text-slate-500 mt-0.5">Real-time highway views refreshed from NZTA feeds.</p>
            </div>
            <button
              type="button"
              onClick={() => onOpenMap({ openGallery: true })}
              className="text-sm font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
            >
              Browse all ({cameras.length})
            </button>
          </div>

          {featuredCameras.length === 0 ? (
            <div className="bg-white border border-slate-200/80 rounded-2xl p-8 text-center text-sm text-slate-500">
              Loading live NZTA camera snapshots...
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {featuredCameras.map((camera) => (
                <button
                  key={camera.id}
                  type="button"
                  onClick={() => onOpenMap({ center: [camera.latitude, camera.longitude], zoom: 15 })}
                  className="group bg-white border border-slate-200/80 rounded-2xl overflow-hidden text-left hover:border-blue-300 hover:shadow-md active:scale-[0.99] transition-all flex flex-col"
                >
                  <div className="relative aspect-[16/10] w-full bg-slate-100 flex items-center justify-center overflow-hidden">
                    <Camera size={24} className="text-slate-300" />
                    {camera.imageUrl && (
                      <img
                        src={camera.imageUrl}
                        alt={camera.name}
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    )}
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between w-full">
                    <div>
                      <h3 className="font-bold text-sm text-slate-900 group-hover:text-blue-600 transition-colors line-clamp-1">
                        {camera.name}
                      </h3>
                      <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                        {camera.description}
                      </p>
                    </div>
                    <p className="text-xs text-slate-400 mt-3">
                      {[camera.highway, camera.region, camera.direction].filter(Boolean).join(' · ') || 'State Highway'}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Active Highway Incidents */}
        <section id="incidents" className="space-y-4">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900">Active Road Events</h2>
              <p className="text-sm text-slate-500 mt-0.5">Priority closures, roadworks, and warnings across New Zealand.</p>
            </div>
            <button
              type="button"
              onClick={() => onOpenMap({ layers: { traffic: false, speed: false, incidents: true } })}
              className="text-sm font-semibold text-blue-600 hover:text-blue-700 whitespace-nowrap shrink-0"
            >
              Show on map
            </button>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-2xl divide-y divide-slate-100 overflow-hidden">
            {highlightedIncidents.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                No active road events reported right now.
              </div>
            ) : (
              highlightedIncidents.map((incident) => (
                <button
                  key={incident.id}
                  type="button"
                  onClick={() => onOpenMap({ center: [incident.latitude, incident.longitude], zoom: 14 })}
                  className="w-full min-h-[64px] px-4 py-3.5 sm:px-5 text-left hover:bg-slate-50 transition-colors flex items-start sm:items-center justify-between gap-4"
                >
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div className="mt-0.5 w-9 h-9 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                      {incident.type === 'roadworks' ? (
                        <Construction size={17} className="text-amber-600" />
                      ) : (
                        <AlertTriangle size={17} className={incident.impact === 'high' ? 'text-red-600' : 'text-orange-600'} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{incident.name}</p>
                      <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">{incident.description}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`text-xs font-semibold capitalize ${incident.impact === 'high' ? 'text-red-600' : 'text-slate-500'}`}>
                      {incident.impact} impact
                    </span>
                    <ArrowRight size={15} className="text-slate-400" />
                  </div>
                </button>
              ))
            )}
          </div>
        </section>
      </main>

      {/* Mobile Sticky Bottom CTA */}
      <div className="md:hidden fixed bottom-0 inset-x-0 z-30 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-gradient-to-t from-slate-50 via-slate-50/95 to-transparent pointer-events-none">
        <button
          type="button"
          onClick={() => onOpenMap()}
          className="pointer-events-auto w-full min-h-[48px] bg-blue-600 text-white font-semibold text-sm rounded-xl shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 active:scale-[0.98] transition-transform"
        >
          <Navigation size={17} />
          <span>Open Interactive Map</span>
        </button>
      </div>
    </div>
  );
}
