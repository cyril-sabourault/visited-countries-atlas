import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react';
import { createMockTrips } from '../data/mockTrips';
import type { MapProjectionMode, PanelMode, TripRecord } from '../domain/types';
import { useAtlas } from '../state/AtlasContext';
import { parseAtlasImport, serializeAtlasExport } from '../storage/atlasStorage';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

const PROJECTION_MODES: { value: MapProjectionMode; label: string; description: string }[] = [
  {
    value: 'flat',
    label: 'Flat 2D Map (Equal Earth)',
    description: 'Default — balanced area-preserving flat world projection.',
  },
  {
    value: 'globe',
    label: '3D Globe',
    description: 'Interactive spherical globe—drag to spin, scroll to zoom.',
  },
];

const PANEL_MODES: { value: PanelMode; label: string; description: string }[] = [
  {
    value: 'popover',
    label: 'Anchored Popover',
    description:
      'Default — positions itself beside the selected country without covering it, and can be dragged or collapsed while you explore the map.',
  },
  {
    value: 'side-panel',
    label: 'Side Panel',
    description: 'Slides in on the right while keeping the world map visible beside your notes.',
  },
  {
    value: 'modal',
    label: 'Centered Modal',
    description: 'Opens a focused dialog over a softly dimmed backdrop (Esc or click outside to close).',
  },
];

type PendingDataAction =
  | { type: 'load-mock' }
  | { type: 'clear-all' }
  | { type: 'import-json'; trips: TripRecord[] }
  | null;

function readFileAsText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsText(file);
  });
}

export function SettingsDrawer() {
  const {
    settingsOpen,
    setSettingsOpen,
    preferences,
    trips,
    setShowAntarctica,
    setMapProjection,
    setPanelMode,
    replaceAllTrips,
  } = useAtlas();
  const headingId = useId();
  const antarcticaId = useId();
  const importInputId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [pendingAction, setPendingAction] = useState<PendingDataAction>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [dataMessage, setDataMessage] = useState<{ text: string; isError?: boolean } | null>(null);

  useEffect(() => {
    if (!settingsOpen) {
      setStatusMessage(null);
      setDataMessage(null);
      setPendingAction(null);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !pendingAction) {
        setSettingsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [pendingAction, setSettingsOpen, settingsOpen]);

  if (!settingsOpen) return null;

  const applyMockTrips = () => {
    const mock = createMockTrips();
    replaceAllTrips(mock);
    const uniqueCountries = new Set(mock.flatMap((t) => t.countryCodes)).size;
    setStatusMessage(`Loaded ${mock.length} sample trips across ${uniqueCountries} destinations.`);
    setDataMessage(null);
  };

  const applyImportedTrips = (imported: TripRecord[]) => {
    replaceAllTrips(imported);
    const uniqueCountries = new Set(imported.flatMap((t) => t.countryCodes)).size;
    setDataMessage({
      text: `Imported ${imported.length} ${
        imported.length === 1 ? 'trip' : 'trips'
      } across ${uniqueCountries} ${uniqueCountries === 1 ? 'destination' : 'destinations'}.`,
    });
    setStatusMessage(null);
  };

  const handleLoadMockClick = () => {
    if (trips.length > 0) {
      setPendingAction({ type: 'load-mock' });
      return;
    }
    applyMockTrips();
  };

  const handleExportJson = () => {
    const json = serializeAtlasExport(trips);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStamp = new Date().toISOString().slice(0, 10);
    const link = document.createElement('a');
    link.href = url;
    link.download = `world-atlas-trips-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    setDataMessage({
      text: `Exported ${trips.length} ${trips.length === 1 ? 'trip' : 'trips'} to JSON.`,
    });
  };

  const handleImportFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input so re-importing the same file works cleanly
    e.target.value = '';
    if (!file) return;

    try {
      const raw = await readFileAsText(file);
      const parsed = parseAtlasImport(raw);
      if (!parsed.ok) {
        setDataMessage({ text: parsed.error, isError: true });
        return;
      }

      if (trips.length > 0) {
        setPendingAction({ type: 'import-json', trips: parsed.trips });
      } else {
        applyImportedTrips(parsed.trips);
      }
    } catch {
      setDataMessage({ text: 'Could not read the selected file.', isError: true });
    }
  };

  const handleConfirmAction = () => {
    if (!pendingAction) return;
    if (pendingAction.type === 'load-mock') {
      applyMockTrips();
    } else if (pendingAction.type === 'clear-all') {
      replaceAllTrips([]);
      setStatusMessage('Cleared all trips from this browser.');
      setDataMessage(null);
    } else if (pendingAction.type === 'import-json') {
      applyImportedTrips(pendingAction.trips);
    }
    setPendingAction(null);
  };

  const confirmTitle =
    pendingAction?.type === 'clear-all' ? 'Clear all trips?' : 'Replace current trips?';

  const confirmDescription = (() => {
    if (!pendingAction) return '';
    if (pendingAction.type === 'load-mock') {
      return `Loading sample trips will replace your ${trips.length} existing ${
        trips.length === 1 ? 'trip' : 'trips'
      } in this browser.`;
    }
    if (pendingAction.type === 'import-json') {
      return `Importing ${pendingAction.trips.length} ${
        pendingAction.trips.length === 1 ? 'trip' : 'trips'
      } will replace your ${trips.length} existing ${
        trips.length === 1 ? 'trip' : 'trips'
      } in this browser.`;
    }
    return `Remove all ${trips.length} saved ${
      trips.length === 1 ? 'trip' : 'trips'
    } from this browser? This action cannot be undone.`;
  })();

  return (
    <>
      <aside
        id="settings-drawer"
        role="dialog"
        aria-labelledby={headingId}
        className="panel-shell drawer-left"
      >
        <header className="panel-header">
          <div className="panel-title-wrap">
            <div className="panel-eyebrow">Preferences</div>
            <h2 id={headingId} className="panel-title">
              Settings
            </h2>
          </div>

          <button
            type="button"
            className="btn-icon"
            aria-label="Close Settings"
            onClick={() => setSettingsOpen(false)}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </header>

        <div className="panel-body">
          <section className="settings-section" aria-labelledby="settings-map-display">
            <h3 id="settings-map-display" className="settings-section-title">
              Map Display
            </h3>

            <fieldset className="settings-radio-group" style={{ marginBottom: '0.75rem' }}>
              <legend className="visually-hidden">Choose map projection</legend>
              {PROJECTION_MODES.map((option) => (
                <label key={option.value} className="settings-radio-card">
                  <input
                    type="radio"
                    name="mapProjection"
                    value={option.value}
                    checked={preferences.mapProjection === option.value}
                    onChange={() => setMapProjection(option.value)}
                  />
                  <span>
                    <span className="settings-toggle-title">{option.label}</span>
                    <span className="settings-toggle-desc">{option.description}</span>
                  </span>
                </label>
              ))}
            </fieldset>

            <label className="settings-toggle-row" htmlFor={antarcticaId}>
              <span>
                <span className="settings-toggle-title">Show Antarctica</span>
                <span className="settings-toggle-desc">
                  Include Antarctica on the Equal Earth map projection (hidden by default so inhabited
                  continents fill the screen).
                </span>
              </span>
              <input
                id={antarcticaId}
                type="checkbox"
                className="settings-checkbox"
                checked={preferences.showAntarctica}
                onChange={(e) => setShowAntarctica(e.target.checked)}
              />
            </label>

            <p className="settings-note">
              Distinct islands and overseas territories—including Corsica, Sardinia, Sicily, French
              Guiana, Réunion, Canary &amp; Balearic Islands, Azores &amp; Madeira, Hawaii, Alaska,
              Svalbard, Galápagos, and Socotra—are independently selectable destinations.
            </p>
          </section>

          <section className="settings-section" aria-labelledby="settings-panel-mode">
            <h3 id="settings-panel-mode" className="settings-section-title">
              Trip Form Panel Style
            </h3>

            <fieldset className="settings-radio-group">
              <legend className="visually-hidden">Choose trip form panel presentation style</legend>
              {PANEL_MODES.map((option) => (
                <label key={option.value} className="settings-radio-card">
                  <input
                    type="radio"
                    name="panelMode"
                    value={option.value}
                    checked={preferences.panelMode === option.value}
                    onChange={() => setPanelMode(option.value)}
                  />
                  <span>
                    <span className="settings-toggle-title">{option.label}</span>
                    <span className="settings-toggle-desc">{option.description}</span>
                  </span>
                </label>
              ))}
            </fieldset>
          </section>

          <section className="settings-section" aria-labelledby="settings-storage">
            <h3 id="settings-storage" className="settings-section-title">
              Data Storage &amp; Backup
            </h3>
            <p className="settings-note" style={{ marginTop: 0, marginBottom: '0.75rem' }}>
              Your visited countries, trip dates, stopover routes, and memories are saved locally in
              this browser. Export a JSON backup anytime or import one on another device.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={trips.length === 0}
                title={trips.length === 0 ? 'Add at least one trip to export' : 'Download all trips as JSON'}
                onClick={handleExportJson}
              >
                Export JSON
              </button>

              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                Import JSON
              </button>

              <label htmlFor={importInputId} className="visually-hidden">
                Import trips JSON file
              </label>
              <input
                ref={fileInputRef}
                id={importInputId}
                type="file"
                accept="application/json,.json"
                className="visually-hidden"
                onChange={handleImportFileChange}
              />
            </div>

            {dataMessage && (
              <p
                role={dataMessage.isError ? 'alert' : 'status'}
                aria-live="polite"
                className="settings-note"
                style={{
                  color: dataMessage.isError ? 'var(--color-danger)' : 'var(--color-accent)',
                  fontWeight: 500,
                }}
              >
                {dataMessage.text}
              </p>
            )}
          </section>

          <section className="settings-section" aria-labelledby="settings-demo-data">
            <h3 id="settings-demo-data" className="settings-section-title">
              Demo Data
            </h3>
            <p className="settings-note" style={{ marginTop: 0, marginBottom: '0.75rem' }}>
              Populate the atlas with curated sample trips—including multi-country journeys, varied
              date formats, stopover city routes, and travel notes—to showcase the site.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleLoadMockClick}
              >
                Load sample trips
              </button>
              {trips.length > 0 && (
                <button
                  type="button"
                  className="btn btn-danger-ghost"
                  onClick={() => setPendingAction({ type: 'clear-all' })}
                >
                  Clear all trips
                </button>
              )}
            </div>
            {statusMessage && (
              <p
                role="status"
                aria-live="polite"
                className="settings-note"
                style={{ color: 'var(--color-accent)', fontWeight: 500 }}
              >
                {statusMessage}
              </p>
            )}
          </section>

          <section className="settings-section" aria-labelledby="settings-multiselect">
            <h3 id="settings-multiselect" className="settings-section-title">
              Multi-Country Trips
            </h3>
            <p className="settings-note" style={{ marginTop: 0 }}>
              Hold <strong>Cmd</strong> (macOS) or <strong>Ctrl</strong> (Windows/Linux) while
              clicking countries—or <strong>press and hold</strong> any country on the map—to select
              several destinations for a single trip. You can also add destinations directly inside
              the trip form.
            </p>
          </section>
        </div>
      </aside>

      <ConfirmDeleteModal
        open={pendingAction !== null}
        title={confirmTitle}
        description={confirmDescription}
        onConfirm={handleConfirmAction}
        onCancel={() => setPendingAction(null)}
      />
    </>
  );
}
