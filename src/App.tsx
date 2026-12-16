import { useEffect, useRef } from 'react';
import { AllTripsDrawer } from './components/AllTripsDrawer';
import { CountryPanelContainer } from './components/CountryPanelContainer';
import { MinimalCornerHUD } from './components/MinimalCornerHUD';
import { MultiSelectBar } from './components/MultiSelectBar';
import { SettingsDrawer } from './components/SettingsDrawer';
import { SyncConflictModal } from './components/SyncConflictModal';
import { WorldMapCanvas, type WorldMapHandle } from './components/WorldMapCanvas';
import { AtlasProvider } from './state/AtlasContext';
import { MapPanelsProvider } from './state/MapPanelsContext';
import type { AtlasRepository } from './storage/atlasStorage';
import type { CloudSyncAdapter } from './storage/cloudSync';
import {
  applyColorSchemeToDocument,
  COLOR_SCHEME_STORAGE_KEY,
  readStoredColorScheme,
} from './utils/theme';

interface AppProps {
  repository?: AtlasRepository;
  cloudSync?: CloudSyncAdapter;
}

function AtlasShell() {
  const mapRef = useRef<WorldMapHandle | null>(null);

  useEffect(() => {
    applyColorSchemeToDocument(readStoredColorScheme());
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === COLOR_SCHEME_STORAGE_KEY) {
        applyColorSchemeToDocument(readStoredColorScheme());
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return (
    <main className="atlas-app">
      <WorldMapCanvas ref={mapRef} />
      <MinimalCornerHUD
        onZoomIn={() => mapRef.current?.zoomIn()}
        onZoomOut={() => mapRef.current?.zoomOut()}
        onResetView={() => mapRef.current?.resetView()}
      />
      <AllTripsDrawer />
      <SettingsDrawer />
      <MultiSelectBar />
      <CountryPanelContainer />
      <SyncConflictModal />
    </main>
  );
}

export function App({ repository, cloudSync }: AppProps) {
  return (
    <AtlasProvider repository={repository} cloudSync={cloudSync}>
      <MapPanelsProvider>
        <AtlasShell />
      </MapPanelsProvider>
    </AtlasProvider>
  );
}

export default App;
