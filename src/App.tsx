import { useRef } from 'react';
import { AllTripsDrawer } from './components/AllTripsDrawer';
import { CountryPanelContainer } from './components/CountryPanelContainer';
import { MinimalCornerHUD } from './components/MinimalCornerHUD';
import { MultiSelectBar } from './components/MultiSelectBar';
import { SettingsDrawer } from './components/SettingsDrawer';
import { WorldMapCanvas, type WorldMapHandle } from './components/WorldMapCanvas';
import { AtlasProvider } from './state/AtlasContext';
import type { AtlasRepository } from './storage/atlasStorage';

interface AppProps {
  repository?: AtlasRepository;
}

function AtlasShell() {
  const mapRef = useRef<WorldMapHandle | null>(null);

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
    </main>
  );
}

export function App({ repository }: AppProps) {
  return (
    <AtlasProvider repository={repository}>
      <AtlasShell />
    </AtlasProvider>
  );
}

export default App;
