import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { compareTripsChronologically, formatTripDate, MONTH_NAMES } from '../domain/date';
import type { SortDirection, TripRecord } from '../domain/types';
import { getNormalizedCountries } from '../map/worldData';
import { useAtlas } from '../state/AtlasContext';
import { getLeftDrawerFallbackRect, useRegisterMapPanel } from '../state/MapPanelsContext';
import { hasLinksInText } from '../utils/linkify';

interface TimelineMonthBucket {
  month: number; // 1..12
  label: string;
  trips: TripRecord[];
}

interface TimelineYearGroup {
  year: number;
  months: TimelineMonthBucket[];
  yearOnlyTrips: TripRecord[];
}

export function buildVerticalTimelineGroups(
  trips: TripRecord[],
  sortDirection: SortDirection,
): { yearGroups: TimelineYearGroup[]; undatedTrips: TripRecord[] } {
  const sorted = [...trips].sort((a, b) => compareTripsChronologically(a, b, sortDirection));
  const undatedTrips = sorted.filter((t) => !t.startDate);
  const datedTrips = sorted.filter((t) => Boolean(t.startDate));

  const yearMap = new Map<
    number,
    { monthMap: Map<number, TripRecord[]>; yearOnlyTrips: TripRecord[] }
  >();

  for (const trip of datedTrips) {
    const start = trip.startDate!;
    let bucket = yearMap.get(start.year);
    if (!bucket) {
      bucket = { monthMap: new Map(), yearOnlyTrips: [] };
      yearMap.set(start.year, bucket);
    }

    // Group strictly by start month (handles overlapping trips cleanly); only months with trips exist
    if (start.month !== undefined) {
      const mList = bucket.monthMap.get(start.month);
      if (mList) {
        mList.push(trip);
      } else {
        bucket.monthMap.set(start.month, [trip]);
      }
    } else {
      bucket.yearOnlyTrips.push(trip);
    }
  }

  const orderedYears = Array.from(yearMap.keys()).sort((a, b) =>
    sortDirection === 'desc' ? b - a : a - b,
  );

  const yearGroups: TimelineYearGroup[] = orderedYears.map((year) => {
    const { monthMap, yearOnlyTrips } = yearMap.get(year)!;
    const orderedMonths = Array.from(monthMap.keys()).sort((a, b) =>
      sortDirection === 'desc' ? b - a : a - b,
    );

    const months: TimelineMonthBucket[] = orderedMonths.map((month) => ({
      month,
      label: MONTH_NAMES[month - 1],
      trips: monthMap.get(month)!,
    }));

    return { year, months, yearOnlyTrips };
  });

  return { yearGroups, undatedTrips };
}

export function AllTripsDrawer() {
  const {
    allTripsOpen,
    settingsOpen,
    setAllTripsOpen,
    trips,
    visitedVisibleCount,
    worldMap,
    selectCountriesAndFocus,
  } = useAtlas();
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');
  const headingId = useId();
  const drawerRef = useRef<HTMLElement | null>(null);

  useRegisterMapPanel({
    id: 'all-trips-drawer',
    active: allTripsOpen,
    ref: drawerRef,
    dock: 'auto-drawer',
    getFallbackRect: getLeftDrawerFallbackRect,
  });

  const allCountryNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of getNormalizedCountries()) {
      map.set(c.code, c.name);
    }
    return map;
  }, []);

  const { yearGroups, undatedTrips } = useMemo(
    () => buildVerticalTimelineGroups(trips, sortDirection),
    [sortDirection, trips],
  );

  useEffect(() => {
    if (!allTripsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !settingsOpen) {
        setAllTripsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [allTripsOpen, setAllTripsOpen, settingsOpen]);

  if (!allTripsOpen) return null;

  const formatDestinationsLabel = (codes: string[]) =>
    codes.map((c) => allCountryNames.get(c) ?? c).join(' · ');

  const renderTripCard = (trip: TripRecord, undated: boolean) => {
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
          {trip.stopovers && trip.stopovers.length > 0 && (
            <span className="timeline-stops-preview">
              {trip.stopovers.map((s) => s.name).join(' → ')}
            </span>
          )}
          {trip.notes && <span className="timeline-preview">{trip.notes}</span>}
          {containsLink && <span className="timeline-link-tag">Includes link</span>}
        </button>
      </li>
    );
  };

  return (
    <aside
      ref={drawerRef}
      id="all-trips-drawer"
      role="dialog"
      aria-labelledby={headingId}
      className="panel-shell drawer-left"
    >
      <header className="panel-header panel-header-compact">
        <div className="panel-title-wrap">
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
              <span className="memory-count timeline-summary-counter" aria-live="polite">
                <strong>{visitedVisibleCount}</strong>{' '}
                {visitedVisibleCount === 1 ? 'country' : 'countries'} visited,{' '}
                <strong>{trips.length}</strong> {trips.length === 1 ? 'trip' : 'trips'}
              </span>
            </div>

            <div className="timeline-stage">
              <div
                className="sort-segmented timeline-sort-aligned"
                role="group"
                aria-label="Sort trips chronologically"
              >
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

              {yearGroups.length > 0 && (
                <div className="vertical-timeline" aria-label="Trip timeline by year and month">
                  {yearGroups.map((group) => (
                    <section
                      key={group.year}
                      className="timeline-year-group"
                      aria-label={`Trips in ${group.year}`}
                    >
                      <div className="timeline-year-row">
                        <span className="timeline-year-dot" aria-hidden="true" />
                        <h3 className="timeline-year-heading">{group.year}</h3>
                      </div>

                      <div className="timeline-year-content">
                        {group.months.map((monthBucket) => (
                          <div key={monthBucket.month} className="timeline-month-group">
                            <div className="timeline-month-row">
                              <span className="timeline-month-dot" aria-hidden="true" />
                              <h4 className="timeline-month-heading">{monthBucket.label}</h4>
                            </div>
                            <ul className="trip-list timeline-month-trips">
                              {monthBucket.trips.map((trip) => renderTripCard(trip, false))}
                            </ul>
                          </div>
                        ))}

                        {group.yearOnlyTrips.length > 0 && (
                          <div className="timeline-month-group">
                            <ul className="trip-list timeline-month-trips">
                              {group.yearOnlyTrips.map((trip) => renderTripCard(trip, false))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </section>
                  ))}
                </div>
              )}

              {undatedTrips.length > 0 && (
                <section className="timeline-undated-section" aria-label="Undated trips">
                  <h3 className="timeline-section-label">Date not set</h3>
                  <ul className="trip-list">
                    {undatedTrips.map((trip) => renderTripCard(trip, true))}
                  </ul>
                </section>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
