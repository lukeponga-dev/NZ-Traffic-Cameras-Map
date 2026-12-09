import React, { Suspense, useCallback, useEffect, useState } from 'react';
import HomePage, { MapLaunchOptions } from './components/HomePage';
import type { MapLaunchPayload } from './components/Map';
import { fetchNZTAData, getInitialNZTAData, NZTACamera, NZTAIncident } from './services/nzta';

const NZMap = React.lazy(() => import('./components/Map'));

export default function App() {
  const [view, setView] = useState<'home' | 'map'>('home');
  const [launchConfig, setLaunchConfig] = useState<MapLaunchPayload | null>(null);
  const [data, setData] = useState<{ cameras: NZTACamera[]; incidents: NZTAIncident[] }>(() =>
    getInitialNZTAData()
  );

  useEffect(() => {
    let active = true;
    fetchNZTAData().then((next) => {
      if (active) setData(next);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleOpenMap = useCallback((options?: MapLaunchOptions) => {
    setLaunchConfig({
      ...(options ?? {}),
      nonce: Date.now(),
    });
    setView('map');
  }, []);

  const handleBackHome = useCallback(() => {
    setView('home');
  }, []);

  return (
    <div className="h-[100dvh] w-full overflow-hidden bg-slate-950">
      {view === 'home' ? (
        <HomePage
          cameras={data.cameras}
          incidents={data.incidents}
          onOpenMap={handleOpenMap}
        />
      ) : (
        <Suspense
          fallback={
            <div className="h-[100dvh] w-full bg-slate-900 text-slate-200 flex items-center justify-center">
              <div className="flex items-center gap-3 text-sm font-medium">
                <div className="h-5 w-5 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
                <span>Loading interactive map...</span>
              </div>
            </div>
          }
        >
          <NZMap
            cameras={data.cameras}
            incidents={data.incidents}
            launchConfig={launchConfig}
            onBackHome={handleBackHome}
          />
        </Suspense>
      )}
    </div>
  );
}
