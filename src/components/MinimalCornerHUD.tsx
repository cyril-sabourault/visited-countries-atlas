import { useEffect, useId, useState } from 'react';
import { useAtlas } from '../state/AtlasContext';
import { useIsSmallViewport } from '../utils/viewport';
import { CountrySearch } from './CountrySearch';
import { UserAvatar } from './UserAvatar';

interface MinimalCornerHUDProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
}

export function MinimalCornerHUD({
  onZoomIn,
  onZoomOut,
  onResetView,
}: MinimalCornerHUDProps) {
  const {
    visitedVisibleCount,
    trips,
    allTripsOpen,
    settingsOpen,
    storageWarning,
    authAvailable,
    authLoading,
    user,
    setAllTripsOpen,
    setSettingsOpen,
    signInWithGoogle,
    dismissStorageWarning,
  } = useAtlas();

  const isSmallViewport = useIsSmallViewport();
  const [mobileCounterOpen, setMobileCounterOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const counterId = useId();

  useEffect(() => {
    if (!isSmallViewport) {
      setMobileCounterOpen(false);
    }
  }, [isSmallViewport]);

  const showCounter = !isSmallViewport || mobileCounterOpen;

  return (
    <>
      {/* Top-Left: Quiet Editorial Title & Visited Counter */}
      <header className={`hud-top-left${isSmallViewport && mobileCounterOpen ? ' is-counter-open' : ''}`}>
        <h1 className="hud-brand">
          {isSmallViewport ? (
            <button
              type="button"
              className="hud-brand-btn"
              aria-expanded={mobileCounterOpen}
              aria-controls={counterId}
              onClick={() => setMobileCounterOpen((v) => !v)}
            >
              Atlas
            </button>
          ) : (
            'Atlas'
          )}
        </h1>
        <span
          id={counterId}
          className="hud-counter"
          aria-live="polite"
          hidden={!showCounter}
        >
          {visitedVisibleCount === 0 ? (
            'Click any country to begin'
          ) : (
            <>
              <strong>{visitedVisibleCount}</strong> visited · {trips.length}{' '}
              {trips.length === 1 ? 'trip' : 'trips'}
            </>
          )}
        </span>
      </header>

      {/* Top-Right: Search, All Trips, and Sign-in/Settings or User Avatar */}
      <nav
        className={`hud-top-right${searchOpen ? ' is-search-open' : ''}`}
        aria-label="Atlas controls"
      >
        <CountrySearch onOpenChange={setSearchOpen} />

        <div className="hud-pill-group">
          <button
            type="button"
            className="hud-btn"
            aria-expanded={allTripsOpen}
            aria-controls="all-trips-drawer"
            onClick={() => setAllTripsOpen(!allTripsOpen)}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" strokeLinecap="round" />
            </svg>
            <span className="hud-btn-label">All Trips</span>
          </button>

          <span className="hud-divider" aria-hidden="true" />

          {user ? (
            <button
              type="button"
              className="hud-btn hud-avatar-btn"
              aria-label="Settings"
              aria-expanded={settingsOpen}
              aria-controls="settings-drawer"
              title={`${user.displayName || user.email || 'Account'} — Settings`}
              onClick={() => setSettingsOpen(!settingsOpen)}
            >
              <UserAvatar user={user} size="sm" />
            </button>
          ) : (
            <>
              {authAvailable && (
                <>
                  <button
                    type="button"
                    className="hud-btn hud-signin-btn"
                    disabled={authLoading}
                    onClick={() => void signInWithGoogle()}
                  >
                    {authLoading ? 'Signing in…' : 'Sign in'}
                  </button>
                  <span className="hud-divider" aria-hidden="true" />
                </>
              )}

              <button
                type="button"
                className="hud-btn hud-btn-icon"
                aria-label="Settings"
                aria-expanded={settingsOpen}
                aria-controls="settings-drawer"
                title="Settings"
                onClick={() => setSettingsOpen(!settingsOpen)}
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <circle cx="12" cy="12" r="3" />
                  <path
                    d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            </>
          )}
        </div>
      </nav>

      {/* Bottom-Right: Compact Zoom & Reset Controls */}
      <div className="hud-bottom-right" role="group" aria-label="Map zoom controls">
        <button
          type="button"
          className="hud-zoom-btn"
          aria-label="Zoom in"
          title="Zoom in"
          onClick={onZoomIn}
        >
          +
        </button>
        <button
          type="button"
          className="hud-zoom-btn"
          aria-label="Zoom out"
          title="Zoom out"
          onClick={onZoomOut}
        >
          −
        </button>
        <button
          type="button"
          className="hud-zoom-btn"
          aria-label="Reset world view"
          title="Reset world view"
          onClick={onResetView}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M3 12a9 9 0 1 0 3-6.7L3 8" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M3 3v5h5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      {/* Conditional Local Storage Notice */}
      {storageWarning && (
        <div className="storage-warning-banner" role="status" aria-live="polite">
          <span>{storageWarning}</span>
          <button
            type="button"
            className="btn-icon"
            style={{ width: 26, height: 26, color: 'inherit' }}
            aria-label="Dismiss storage notice"
            onClick={dismissStorageWarning}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      )}
    </>
  );
}
