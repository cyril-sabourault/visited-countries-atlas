import { useEffect, useId, useState } from 'react';
import { createMockTrips } from '../data/mockTrips';
import type { PanelMode } from '../domain/types';
import { useAtlas } from '../state/AtlasContext';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';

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

type PendingDataAction = 'load-mock' | 'clear-all' | null;

export function SettingsDrawer() {
  const {
    settingsOpen,
    setSettingsOpen,
    preferences,
    trips,
    setShowAntarctica,
    setPanelMode,
    replaceAllTrips,
  } = useAtlas();
  const headingId = useId();
  const antarcticaId = useId();

  const [pendingAction, setPendingAction] = useState<PendingDataAction>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!settingsOpen) {
      setStatusMessage(null);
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
  };

  const handleLoadMockClick = () => {
    if (trips.length > 0) {
      setPendingAction('load-mock');
      return;
    }
    applyMockTrips();
  };

  const handleConfirmAction = () => {
    if (pendingAction === 'load-mock') {
      applyMockTrips();
    } else if (pendingAction === 'clear-all') {
      replaceAllTrips([]);
      setStatusMessage('Cleared all trips from this browser.');
    }
    setPendingAction(null);
  };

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
                  onClick={() => setPendingAction('clear-all')}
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

          <section className="settings-section" aria-labelledby="settings-storage">
            <h3 id="settings-storage" className="settings-section-title">
              Data Storage
            </h3>
            <p className="settings-note" style={{ marginTop: 0 }}>
              Your visited countries, trip dates, memories, and display preferences are saved locally
              in this browser. User accounts and cross-device cloud sync are planned for the next
              iteration.
            </p>
          </section>
        </div>
      </aside>

      <ConfirmDeleteModal
        open={pendingAction !== null}
        title={pendingAction === 'load-mock' ? 'Replace current trips?' : 'Clear all trips?'}
        description={
          pendingAction === 'load-mock'
            ? `Loading sample trips will replace your ${trips.length} existing ${
                trips.length === 1 ? 'trip' : 'trips'
              } in this browser.`
            : `Remove all ${trips.length} saved ${
                trips.length === 1 ? 'trip' : 'trips'
              } from this browser? This action cannot be undone.`
        }
        onConfirm={handleConfirmAction}
        onCancel={() => setPendingAction(null)}
      />
    </>
  );
}
