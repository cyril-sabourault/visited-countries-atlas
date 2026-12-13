import { useEffect, useId, useMemo, useState } from 'react';
import { compareTripsChronologically, formatTripDate } from '../domain/date';
import type { SortDirection } from '../domain/types';
import { getNormalizedCountries } from '../map/worldData';
import { useAtlas } from '../state/AtlasContext';
import { hasLinksInText } from '../utils/linkify';

export function AllTripsDrawer() {
  const { allTripsOpen, setAllTripsOpen, trips, worldMap, selectCountriesAndFocus } = useAtlas();
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const headingId = useId();

  const allCountryNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of getNormalizedCountries()) {
      map.set(c.code, c.name);
    }
    return map;
  }, []);

  const { datedTrips, undatedTrips } = useMemo(() => {
    const sorted = [...trips].sort((a, b) => compareTripsChronologically(a, b, sortDirection));
    return {
      datedTrips: sorted.filter((t) => Boolean(t.startDate)),
      undatedTrips: sorted.filter((t) => !t.startDate),
    };
  }, [sortDirection, trips]);

  useEffect(() => {
    if (!allTripsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAllTripsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [allTripsOpen, setAllTripsOpen]);

  if (!allTripsOpen) return null;

  const formatDestinationsLabel = (codes: string[]) =>
    codes.map((c) => allCountryNames.get(c) ?? c).join(' · ');

  const renderTripRow = (trip: (typeof trips)[number], undated: boolean) => {
    const label = formatDestinationsLabel(trip.countryCodes);
    const containsLink = hasLinksInText(trip.notes);
    const anyVisible = trip.countryCodes.some((c) => worldMap.byCode.has(c));

    return (
      <li key={trip.id}>
        <button
          type="button"
          className="timeline-item-btn"
          disabled={!anyVisible}
          title={
            anyVisible
              ? `Focus ${label} on map`
              : `${label} is hidden in Map Display settings`
          }
          onClick={() => selectCountriesAndFocus(trip.countryCodes)}
        >
          <div className="timeline-item-top">
            <span className="timeline-country">{label}</span>
            <span className={`timeline-date ${undated ? 'is-undated' : ''}`}>
              {formatTripDate(trip.startDate, trip.endDate)}
            </span>
          </div>
          {trip.notes && <span className="timeline-preview">{trip.notes}</span>}
          {containsLink && <span className="timeline-link-tag">Includes link</span>}
        </button>
      </li>
    );
  };

  return (
    <aside
      id="all-trips-drawer"
      role="dialog"
      aria-labelledby={headingId}
      className="panel-shell drawer-left"
    >
      <header className="panel-header">
        <div className="panel-title-wrap">
          <div className="panel-eyebrow">Chronological Log</div>
          <h2 id={headingId} className="panel-title">
            All Trips
          </h2>
        </div>

        <button
          type="button"
          className="btn-icon"
          aria-label="Close All Trips drawer"
          onClick={() => setAllTripsOpen(false)}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className="panel-body">
        {trips.length === 0 ? (
          <div className="empty-state">
            <h3 className="empty-state-title">Your atlas is ready</h3>
            <p className="empty-state-copy">
              Click any country or island on the map to log your first trip, date, and memories.
            </p>
          </div>
        ) : (
          <>
            <div className="timeline-controls">
              <span className="memory-count">
                {trips.length} {trips.length === 1 ? 'trip' : 'trips'} total
              </span>

              <div className="sort-segmented" role="group" aria-label="Sort trips chronologically">
                <button
                  type="button"
                  className="sort-btn"
                  aria-pressed={sortDirection === 'desc'}
                  onClick={() => setSortDirection('desc')}
                >
                  Newest
                </button>
                <button
                  type="button"
                  className="sort-btn"
                  aria-pressed={sortDirection === 'asc'}
                  onClick={() => setSortDirection('asc')}
                >
                  Oldest
                </button>
              </div>
            </div>

            {datedTrips.length > 0 && (
              <ul className="trip-list">
                {datedTrips.map((trip) => renderTripRow(trip, false))}
              </ul>
            )}

            {undatedTrips.length > 0 && (
              <>
                <h3 className="timeline-section-label">Date not set</h3>
                <ul className="trip-list">
                  {undatedTrips.map((trip) => renderTripRow(trip, true))}
                </ul>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
