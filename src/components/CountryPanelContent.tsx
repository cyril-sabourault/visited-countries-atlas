import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { searchWorldCities } from '../data/worldCities';
import {
  formatTripDate,
  parsePartialDateDraft,
  partialDateToDraft,
  validateDateRange,
} from '../domain/date';
import type { PanelMode, PartialDateDraft, TripRecord, TripStopover } from '../domain/types';
import { getNormalizedCountries, type ProjectedCountry } from '../map/worldData';
import { useAtlas } from '../state/AtlasContext';
import { tokenizeTextWithLinks } from '../utils/linkify';
import { ConfirmDeleteModal } from './ConfirmDeleteModal';
import { DateFunnelInput, type DateFunnelErrors } from './DateFunnelInput';

export interface PanelDragHandlers {
  isDragging: boolean;
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onLostPointerCapture: () => void;
  onKeyDown: (e: ReactKeyboardEvent<HTMLButtonElement>) => void;
}

interface CountryPanelContentProps {
  countries: ProjectedCountry[];
  headingId: string;
  headingLevel?: 1 | 2;
  panelMode: PanelMode;
  canSwitchPanelMode?: boolean;
  onSwitchPanelMode: (mode: PanelMode) => void;
  dragHandlers?: PanelDragHandlers;
  collapsible?: boolean;
  isCollapsed?: boolean;
  animateCollapse?: boolean;
  onToggleCollapse?: () => void;
  dirtyPromptVisible: boolean;
  onDirtyChange: (dirty: boolean) => void;
  onDismissDirtyPrompt: () => void;
  onRequestClose: () => void;
  onForceClose: () => void;
}

type ViewMode = 'memory' | 'add' | 'edit';

const EMPTY_DRAFT: PartialDateDraft = { year: '', month: '', day: '' };

function draftsEqual(a: PartialDateDraft, b: PartialDateDraft): boolean {
  return a.year.trim() === b.year.trim() && a.month === b.month && a.day === b.day;
}

function codesEqual(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function stopoversEqual(a: TripStopover[], b: TripStopover[]): boolean {
  if (a.length !== b.length) return false;
  return a.every(
    (s, i) =>
      s.name === b[i].name &&
      s.countryCode === b[i].countryCode &&
      s.lon === b[i].lon &&
      s.lat === b[i].lat,
  );
}

function generateStopId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `stop-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function normalizeQuery(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function LinkedNotes({ text }: { text: string }) {
  const segments = tokenizeTextWithLinks(text);
  return (
    <p className="trip-card-notes">
      {segments.map((seg, idx) =>
        seg.type === 'link' ? (
          <a
            key={idx}
            href={seg.href}
            target="_blank"
            rel="noopener noreferrer"
            className="trip-link"
          >
            {seg.label}
          </a>
        ) : (
          <span key={idx}>{seg.value}</span>
        ),
      )}
    </p>
  );
}

export function CountryPanelContent({
  countries,
  headingId,
  headingLevel = 2,
  panelMode,
  canSwitchPanelMode = true,
  onSwitchPanelMode,
  dragHandlers,
  collapsible = false,
  isCollapsed = false,
  animateCollapse = false,
  onToggleCollapse,
  dirtyPromptVisible,
  onDirtyChange,
  onDismissDirtyPrompt,
  onRequestClose,
  onForceClose,
}: CountryPanelContentProps) {
  const {
    worldMap,
    tripsByCountry,
    routeColorByTripId,
    addTrip,
    updateTrip,
    deleteTrip,
    selectCountry,
    setMapPickMode,
    setDraftRoutePreview,
  } = useAtlas();

  const collapseRegionRef = useRef<HTMLDivElement | null>(null);
  const [visualCollapsed, setVisualCollapsed] = useState(isCollapsed);
  const [contentHidden, setContentHidden] = useState(isCollapsed);
  const prevCollapsedPropRef = useRef(isCollapsed);

  useLayoutEffect(() => {
    const prev = prevCollapsedPropRef.current;
    prevCollapsedPropRef.current = isCollapsed;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const regionEl = collapseRegionRef.current;
    const hasLayout = Boolean(regionEl && regionEl.getBoundingClientRect().height > 0);

    if (isCollapsed) {
      setVisualCollapsed(true);
      if (prev === false && animateCollapse && !prefersReduced && hasLayout) {
        const timer = window.setTimeout(() => {
          setContentHidden(true);
        }, 380);
        return () => window.clearTimeout(timer);
      }
      setContentHidden(true);
      return;
    }

    // Expanding: expose content first while still at 0fr, then animate 0fr -> 1fr on next frame
    setContentHidden(false);
    if (
      prev === true &&
      animateCollapse &&
      !prefersReduced &&
      typeof window !== 'undefined' &&
      typeof window.requestAnimationFrame === 'function'
    ) {
      void regionEl?.offsetHeight;
      const rafId = window.requestAnimationFrame(() => {
        setVisualCollapsed(false);
      });
      return () => window.cancelAnimationFrame(rafId);
    }
    setVisualCollapsed(false);
  }, [animateCollapse, isCollapsed]);

  const isMultiSelection = countries.length > 1;
  const primaryCountry = countries[0];
  const selectionKey = countries.map((c) => c.code).join(',');

  const trips = isMultiSelection ? [] : tripsByCountry.get(primaryCountry.code) ?? [];
  const isVisited = !isMultiSelection && trips.length > 0;

  const allCountryNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of getNormalizedCountries()) {
      map.set(c.code, c.name);
    }
    return map;
  }, []);

  const [mode, setMode] = useState<ViewMode>(isVisited ? 'memory' : 'add');
  const [editingTripId, setEditingTripId] = useState<string | null>(null);
  const [tripPendingDelete, setTripPendingDelete] = useState<TripRecord | null>(null);

  const [formCountryCodes, setFormCountryCodes] = useState<string[]>(() =>
    countries.map((c) => c.code),
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');

  const [stopovers, setStopovers] = useState<TripStopover[]>([]);
  const [stopoverQuery, setStopoverQuery] = useState('');
  const [stopoverInputFocused, setStopoverInputFocused] = useState(false);
  const [pickingCustomStopName, setPickingCustomStopName] = useState<string | null>(null);

  const [startDraft, setStartDraft] = useState<PartialDateDraft>(EMPTY_DRAFT);
  const [endDraft, setEndDraft] = useState<PartialDateDraft>(EMPTY_DRAFT);
  const [showEndDate, setShowEndDate] = useState(false);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<DateFunnelErrors>({});

  const initialFormSnapshot = useRef({
    countryCodes: countries.map((c) => c.code),
    stopovers: [] as TripStopover[],
    startDraft: EMPTY_DRAFT,
    endDraft: EMPTY_DRAFT,
    notes: '',
  });

  const startYearRef = useRef<HTMLInputElement | null>(null);
  const endYearRef = useRef<HTMLInputElement | null>(null);
  const keepEditingBtnRef = useRef<HTMLButtonElement | null>(null);
  const notesFieldId = useId();
  const stopoverFieldId = useId();
  const dirtyMsgId = useId();

  // Reset form & mode whenever the user switches to a different country selection
  useEffect(() => {
    const codes = countries.map((c) => c.code);
    const singleTrips = codes.length === 1 ? tripsByCountry.get(codes[0]) ?? [] : [];
    setMode(codes.length === 1 && singleTrips.length > 0 ? 'memory' : 'add');
    setEditingTripId(null);
    setTripPendingDelete(null);
    setFormCountryCodes(codes);
    setPickerOpen(false);
    setPickerQuery('');
    setStopovers([]);
    setStopoverQuery('');
    setStopoverInputFocused(false);
    setPickingCustomStopName(null);
    setStartDraft(EMPTY_DRAFT);
    setEndDraft(EMPTY_DRAFT);
    setShowEndDate(false);
    setNotes('');
    setErrors({});
    initialFormSnapshot.current = {
      countryCodes: codes,
      stopovers: [],
      startDraft: EMPTY_DRAFT,
      endDraft: EMPTY_DRAFT,
      notes: '',
    };
    onDirtyChange(false);
    onDismissDirtyPrompt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey]);

  // Sync click-on-map mode when "+ Add destination" or custom stopover pin placement is open
  useEffect(() => {
    if (mode === 'memory') {
      setMapPickMode(null);
      return;
    }

    if (pickingCustomStopName) {
      setMapPickMode({
        type: 'stopover',
        pendingName: pickingCustomStopName,
        onPickLocation: ({ lon, lat, countryCode }) => {
          setStopovers((prev) => [
            ...prev,
            {
              id: generateStopId(),
              name: pickingCustomStopName,
              countryCode,
              lon,
              lat,
            },
          ]);
          setFormCountryCodes((prev) =>
            prev.includes(countryCode) ? prev : [...prev, countryCode],
          );
          setPickingCustomStopName(null);
          setStopoverQuery('');
        },
      });
      return;
    }

    if (pickerOpen) {
      setMapPickMode({
        type: 'destination',
        selectedCodes: formCountryCodes,
        onToggle: (code: string) => {
          setFormCountryCodes((prev) => {
            if (prev.includes(code)) {
              return prev.length > 1 ? prev.filter((c) => c !== code) : prev;
            }
            return [...prev, code];
          });
        },
      });
      return;
    }

    setMapPickMode(null);
  }, [formCountryCodes, mode, pickerOpen, pickingCustomStopName, setMapPickMode]);

  // Live preview of stopover route on the map while adding/editing
  useEffect(() => {
    if (mode === 'memory') {
      setDraftRoutePreview(null);
      return;
    }
    setDraftRoutePreview({
      editingTripId: mode === 'edit' ? editingTripId : null,
      stopovers,
    });
  }, [editingTripId, mode, setDraftRoutePreview, stopovers]);

  // Cleanup map-pick and route preview on unmount
  useEffect(() => {
    return () => {
      setMapPickMode(null);
      setDraftRoutePreview(null);
    };
  }, [setDraftRoutePreview, setMapPickMode]);

  const pickerMatches = useMemo(() => {
    if (!pickerOpen) return [];
    const q = normalizeQuery(pickerQuery);
    const available = worldMap.countries.filter((c) => !formCountryCodes.includes(c.code));
    if (!q) return available.slice(0, 8);
    return available.filter((c) => c.searchKey.includes(q)).slice(0, 8);
  }, [formCountryCodes, pickerOpen, pickerQuery, worldMap.countries]);

  const citySuggestions = useMemo(() => {
    if (!stopoverInputFocused && !stopoverQuery.trim()) return [];
    return searchWorldCities(stopoverQuery, formCountryCodes, 7);
  }, [formCountryCodes, stopoverInputFocused, stopoverQuery]);

  const isDirty =
    mode !== 'memory' &&
    (!codesEqual(formCountryCodes, initialFormSnapshot.current.countryCodes) ||
      !stopoversEqual(stopovers, initialFormSnapshot.current.stopovers) ||
      !draftsEqual(startDraft, initialFormSnapshot.current.startDraft) ||
      !draftsEqual(endDraft, initialFormSnapshot.current.endDraft) ||
      notes !== initialFormSnapshot.current.notes);

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (dirtyPromptVisible) {
      keepEditingBtnRef.current?.focus();
    }
  }, [dirtyPromptVisible]);

  const openAddForm = () => {
    const codes = countries.map((c) => c.code);
    setMode('add');
    setEditingTripId(null);
    setTripPendingDelete(null);
    setFormCountryCodes(codes);
    setPickerOpen(false);
    setPickerQuery('');
    setStopovers([]);
    setStopoverQuery('');
    setStopoverInputFocused(false);
    setPickingCustomStopName(null);
    setStartDraft(EMPTY_DRAFT);
    setEndDraft(EMPTY_DRAFT);
    setShowEndDate(false);
    setNotes('');
    setErrors({});
    initialFormSnapshot.current = {
      countryCodes: codes,
      stopovers: [],
      startDraft: EMPTY_DRAFT,
      endDraft: EMPTY_DRAFT,
      notes: '',
    };
    onDismissDirtyPrompt();
  };

  const openEditForm = (trip: TripRecord) => {
    const sDraft = partialDateToDraft(trip.startDate);
    const eDraft = partialDateToDraft(trip.endDate);
    const existingStops = trip.stopovers ? trip.stopovers.map((s) => ({ ...s })) : [];
    setMode('edit');
    setEditingTripId(trip.id);
    setTripPendingDelete(null);
    setFormCountryCodes([...trip.countryCodes]);
    setPickerOpen(false);
    setPickerQuery('');
    setStopovers(existingStops);
    setStopoverQuery('');
    setStopoverInputFocused(false);
    setPickingCustomStopName(null);
    setStartDraft(sDraft);
    setEndDraft(eDraft);
    setShowEndDate(Boolean(trip.endDate));
    setNotes(trip.notes);
    setErrors({});
    initialFormSnapshot.current = {
      countryCodes: [...trip.countryCodes],
      stopovers: existingStops,
      startDraft: sDraft,
      endDraft: eDraft,
      notes: trip.notes,
    };
    onDismissDirtyPrompt();
  };

  const handleAddCatalogCity = (city: {
    name: string;
    countryCode: string;
    lon: number;
    lat: number;
  }) => {
    setStopovers((prev) => [
      ...prev,
      {
        id: generateStopId(),
        name: city.name,
        countryCode: city.countryCode,
        lon: city.lon,
        lat: city.lat,
      },
    ]);
    setFormCountryCodes((prev) =>
      prev.includes(city.countryCode) ? prev : [...prev, city.countryCode],
    );
    setStopoverQuery('');
    setPickingCustomStopName(null);
  };

  const moveStopover = (index: number, delta: -1 | 1) => {
    setStopovers((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const removeStopover = (id: string) => {
    setStopovers((prev) => prev.filter((s) => s.id !== id));
  };

  const validateStartOnBlur = () => {
    const parsedStart = parsePartialDateDraft(startDraft);
    const parsedEnd = showEndDate ? parsePartialDateDraft(endDraft) : { value: undefined };
    const rangeErr =
      !parsedStart.error && !parsedEnd.error
        ? validateDateRange(parsedStart.value, parsedEnd.value)
        : undefined;
    setErrors((prev) => ({
      ...prev,
      start: parsedStart.error,
      range: rangeErr,
    }));
  };

  const validateEndOnBlur = () => {
    if (!showEndDate) return;
    const parsedStart = parsePartialDateDraft(startDraft);
    const parsedEnd = parsePartialDateDraft(endDraft);
    const rangeErr =
      !parsedStart.error && !parsedEnd.error
        ? validateDateRange(parsedStart.value, parsedEnd.value)
        : undefined;
    setErrors((prev) => ({
      ...prev,
      end: parsedEnd.error,
      range: rangeErr,
    }));
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();

    const parsedStart = parsePartialDateDraft(startDraft);
    const parsedEnd = showEndDate ? parsePartialDateDraft(endDraft) : { value: undefined };
    const rangeErr =
      !parsedStart.error && !parsedEnd.error
        ? validateDateRange(parsedStart.value, parsedEnd.value)
        : undefined;

    if (parsedStart.error || parsedEnd.error || rangeErr) {
      setErrors({
        start: parsedStart.error,
        end: parsedEnd.error,
        range: rangeErr,
      });
      if (parsedStart.error) {
        startYearRef.current?.focus();
      } else {
        endYearRef.current?.focus();
      }
      return;
    }

    const targetCodes = formCountryCodes.length > 0 ? formCountryCodes : [primaryCountry.code];

    if (mode === 'edit' && editingTripId) {
      updateTrip(editingTripId, {
        countryCodes: targetCodes,
        startDate: parsedStart.value,
        endDate: parsedEnd.value,
        notes,
        stopovers,
      });
    } else {
      addTrip({
        countryCodes: targetCodes,
        startDate: parsedStart.value,
        endDate: parsedEnd.value,
        notes,
        stopovers,
      });
    }

    setErrors({});
    setEditingTripId(null);
    setPickerOpen(false);
    setPickingCustomStopName(null);
    setMode('memory');
    onDirtyChange(false);
    onDismissDirtyPrompt();
  };

  const executeConfirmedDelete = () => {
    if (!tripPendingDelete) return;
    const remaining = trips.length - 1;
    deleteTrip(tripPendingDelete.id);
    setTripPendingDelete(null);
    if (remaining === 0) {
      openAddForm();
    }
  };

  const handleCancelForm = () => {
    setPickerOpen(false);
    setPickingCustomStopName(null);
    if (isVisited) {
      setMode('memory');
      setEditingTripId(null);
      setErrors({});
      onDirtyChange(false);
      onDismissDirtyPrompt();
    } else {
      onRequestClose();
    }
  };

  const buildDeleteDescription = (trip: TripRecord): string => {
    const dateLabel = formatTripDate(trip.startDate, trip.endDate);
    const destNames = trip.countryCodes.map((c) => allCountryNames.get(c) ?? c).join(', ');
    if (trip.countryCodes.length > 1) {
      return `Remove the trip (${dateLabel}) across ${destNames}? This action cannot be undone.`;
    }
    if (trips.length === 1) {
      return `Remove this trip (${dateLabel})? This will also unmark ${primaryCountry.name} as visited.`;
    }
    return `Remove this trip to ${primaryCountry.name} (${dateLabel})? This action cannot be undone.`;
  };

  const HeadingTag = headingLevel === 1 ? 'h1' : 'h2';
  const headerTitle = isMultiSelection
    ? `Multi-Country Trip (${countries.length})`
    : primaryCountry.name;

  const trimmedStopQuery = stopoverQuery.trim();
  const hasExactCityMatch = citySuggestions.some(
    (c) => normalizeQuery(c.name) === normalizeQuery(trimmedStopQuery),
  );

  return (
    <>
      {dragHandlers && (
        <div
          className={`panel-drag-bar ${dragHandlers.isDragging ? 'is-dragging' : ''}`}
          onPointerDown={dragHandlers.onPointerDown}
          onLostPointerCapture={dragHandlers.onLostPointerCapture}
        >
          <button
            type="button"
            className={`panel-drag-handle ${dragHandlers.isDragging ? 'is-dragging' : ''}`}
            aria-label={`Move ${headerTitle} panel. Drag or use arrow keys to move.`}
            title="Drag to move panel (or use arrow keys)"
            onPointerDown={(e) => {
              e.stopPropagation();
              dragHandlers.onPointerDown(e);
            }}
            onLostPointerCapture={dragHandlers.onLostPointerCapture}
            onKeyDown={dragHandlers.onKeyDown}
          >
            <svg
              width="20"
              height="10"
              viewBox="0 0 20 10"
              fill="currentColor"
              aria-hidden="true"
            >
              <circle cx="4" cy="3" r="1.3" />
              <circle cx="10" cy="3" r="1.3" />
              <circle cx="16" cy="3" r="1.3" />
              <circle cx="4" cy="7.5" r="1.3" />
              <circle cx="10" cy="7.5" r="1.3" />
              <circle cx="16" cy="7.5" r="1.3" />
            </svg>
          </button>
        </div>
      )}

      <header
        className={`panel-header ${dragHandlers ? 'is-draggable' : ''} ${
          dragHandlers?.isDragging ? 'is-dragging' : ''
        } ${isCollapsed ? 'is-collapsed' : ''}`}
        onPointerDown={dragHandlers?.onPointerDown}
        onLostPointerCapture={dragHandlers?.onLostPointerCapture}
      >
        <div className="panel-title-wrap">
          <div className="panel-eyebrow">
            {isMultiSelection ? (
              <span className="panel-status-pill is-visited">
                {countries.length} destinations
              </span>
            ) : (
              <>
                <span className={`panel-status-pill ${isVisited ? 'is-visited' : 'is-unvisited'}`}>
                  {isVisited ? 'Visited' : 'Not visited yet'}
                </span>
                {primaryCountry.parentName && <span>· {primaryCountry.parentName}</span>}
              </>
            )}
          </div>
          <HeadingTag id={headingId} className="panel-title">
            {headerTitle}
          </HeadingTag>
        </div>

        <div className="panel-header-actions">
          {canSwitchPanelMode &&
            (panelMode === 'popover' ? (
              <button
                type="button"
                className="btn-icon"
                aria-label="Dock as side panel"
                title="Dock as side panel"
                onClick={() => onSwitchPanelMode('side-panel')}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <rect x="3" y="4" width="18" height="16" rx="2" />
                  <path d="M15 4v16" />
                </svg>
              </button>
            ) : (
              <button
                type="button"
                className="btn-icon"
                aria-label="Switch to anchored popover"
                title="Switch to anchored popover"
                onClick={() => onSwitchPanelMode('popover')}
              >
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
                  <rect x="3" y="3" width="14" height="11" rx="2" />
                  <circle cx="18.5" cy="18.5" r="2.2" fill="currentColor" stroke="none" />
                </svg>
              </button>
            ))}

          {collapsible && onToggleCollapse && (
            <button
              type="button"
              className="btn-icon"
              aria-expanded={!isCollapsed}
              aria-label={
                isCollapsed ? `Expand ${headerTitle} panel` : `Collapse ${headerTitle} panel`
              }
              title={isCollapsed ? 'Expand panel' : 'Collapse panel'}
              onClick={onToggleCollapse}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
                className={`panel-chevron-icon ${isCollapsed ? 'is-collapsed' : ''}`}
              >
                <path d="M6 15l6-6 6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
          )}

          <button
            type="button"
            className="btn-icon"
            aria-label={`Close ${headerTitle} panel`}
            onClick={onRequestClose}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </header>

      {isCollapsed && dirtyPromptVisible && (
        <div className="panel-footer">
          <div className="dirty-guard-slot" role="alert">
            <span id={dirtyMsgId}>Unsaved changes</span>
            <div style={{ display: 'flex', gap: '0.35rem' }}>
              <button
                type="button"
                className="btn btn-danger-ghost"
                style={{ minHeight: '30px', padding: '0.2rem 0.55rem', fontSize: '0.78rem' }}
                onClick={onForceClose}
              >
                Discard
              </button>
              <button
                ref={keepEditingBtnRef}
                type="button"
                className="btn btn-secondary"
                style={{ minHeight: '30px', padding: '0.2rem 0.55rem', fontSize: '0.78rem' }}
                aria-describedby={dirtyMsgId}
                onClick={onDismissDirtyPrompt}
              >
                Keep editing
              </button>
            </div>
          </div>
        </div>
      )}

      <div
        ref={collapseRegionRef}
        className={`panel-collapse-region ${visualCollapsed ? 'is-collapsed' : ''}`}
        onTransitionEnd={(e) => {
          if (e.target === e.currentTarget && e.propertyName === 'grid-template-rows' && isCollapsed) {
            setContentHidden(true);
          }
        }}
      >
        <div className="panel-collapse-inner">
          {mode === 'memory' && isVisited ? (
            <div className="panel-body" hidden={contentHidden}>
          <div className="memory-toolbar">
            <span className="memory-count">
              {trips.length} {trips.length === 1 ? 'trip recorded' : 'trips recorded'}
            </span>
            <button type="button" className="btn btn-primary" onClick={openAddForm}>
              + Add trip
            </button>
          </div>

          <ul className="trip-list">
            {trips.map((trip) => {
              const routeColor = routeColorByTripId.get(trip.id);
              return (
                <li key={trip.id} className="trip-card">
                  <div className="trip-card-top">
                    <span className={`trip-card-date ${trip.startDate ? '' : 'is-undated'}`}>
                      {formatTripDate(trip.startDate, trip.endDate)}
                    </span>

                    <div className="trip-card-actions">
                      <button
                        type="button"
                        className="trip-action-btn"
                        onClick={() => openEditForm(trip)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="trip-action-btn is-danger"
                        onClick={() => setTripPendingDelete(trip)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {trip.countryCodes.length > 1 && (
                    <div className="trip-country-pills" aria-label="Destinations in this trip">
                      {trip.countryCodes.map((code) => {
                        const label = allCountryNames.get(code) ?? code;
                        const isCurrent = code === primaryCountry.code;
                        return isCurrent ? (
                          <span key={code} className="trip-country-pill is-current">
                            {label}
                          </span>
                        ) : (
                          <button
                            key={code}
                            type="button"
                            className="trip-country-pill"
                            onClick={() => {
                              if (worldMap.byCode.has(code)) {
                                selectCountry(code, undefined, true);
                              }
                            }}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {trip.stopovers && trip.stopovers.length > 0 && (
                    <div className="trip-route-summary" aria-label="Stopover route">
                      <span
                        className="route-color-dot"
                        style={{ backgroundColor: routeColor ?? 'var(--color-accent)' }}
                        aria-hidden="true"
                      />
                      <span className="trip-route-chain">
                        {trip.stopovers.map((s) => s.name).join(' → ')}
                      </span>
                    </div>
                  )}

                  {trip.notes ? (
                    <LinkedNotes text={trip.notes} />
                  ) : (
                    <p className="trip-card-empty">No notes recorded for this visit.</p>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <form className="trip-form-shell" hidden={contentHidden} onSubmit={handleSubmit} noValidate>
          <div className="trip-form-scroll">
            {/* Destinations in this trip (supports clicking directly on map OR searching!) */}
            <div className="trip-countries-section">
              <div className="trip-countries-header">
                <span className="field-label">
                  Destinations in this trip{' '}
                  <span className="field-optional">({formCountryCodes.length})</span>
                </span>
                <button
                  type="button"
                  className="range-toggle-btn"
                  onClick={() => {
                    setPickingCustomStopName(null);
                    setPickerOpen((v) => !v);
                    setPickerQuery('');
                  }}
                >
                  {pickerOpen ? 'Done adding' : '+ Add destination'}
                </button>
              </div>

              <div className="trip-countries-chips">
                {formCountryCodes.map((code) => {
                  const name = allCountryNames.get(code) ?? code;
                  return (
                    <span key={code} className="country-chip">
                      <span>{name}</span>
                      {formCountryCodes.length > 1 && (
                        <button
                          type="button"
                          className="country-chip-remove"
                          aria-label={`Remove ${name} from trip`}
                          onClick={() =>
                            setFormCountryCodes((prev) => prev.filter((c) => c !== code))
                          }
                        >
                          ×
                        </button>
                      )}
                    </span>
                  );
                })}
              </div>

              {pickerOpen && (
                <div className="inline-country-picker">
                  <p className="picker-map-hint">
                    Click any country directly on the map, or search below:
                  </p>
                  <input
                    type="search"
                    className="field-input"
                    style={{ minHeight: '36px', padding: '0.35rem 0.6rem', fontSize: '0.875rem' }}
                    placeholder="Type a country or island to add..."
                    aria-label="Add another destination to this trip"
                    autoFocus
                    value={pickerQuery}
                    onChange={(e) => setPickerQuery(e.target.value)}
                  />
                  {pickerMatches.length > 0 && (
                    <ul className="inline-picker-list">
                      {pickerMatches.map((item) => (
                        <li key={item.code}>
                          <button
                            type="button"
                            className="inline-picker-option"
                            onClick={() => {
                              setFormCountryCodes((prev) =>
                                prev.includes(item.code) ? prev : [...prev, item.code],
                              );
                              setPickerQuery('');
                            }}
                          >
                            <span>{item.name}</span>
                            {item.parentName && (
                              <span className="search-result-parent">{item.parentName}</span>
                            )}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <DateFunnelInput
              startDraft={startDraft}
              endDraft={endDraft}
              showEndDate={showEndDate}
              errors={errors}
              startYearRef={startYearRef}
              endYearRef={endYearRef}
              onStartChange={(next) => {
                setStartDraft(next);
                if (errors.start || errors.range) {
                  setErrors((prev) => ({ ...prev, start: undefined, range: undefined }));
                }
              }}
              onEndChange={(next) => {
                setEndDraft(next);
                if (errors.end || errors.range) {
                  setErrors((prev) => ({ ...prev, end: undefined, range: undefined }));
                }
              }}
              onShowEndDateChange={(show) => {
                setShowEndDate(show);
                if (!show) {
                  setErrors((prev) => ({ ...prev, end: undefined, range: undefined }));
                }
              }}
              onStartBlur={validateStartOnBlur}
              onEndBlur={validateEndOnBlur}
            />

            {/* Stopover Cities (route rendered on the map) */}
            <fieldset className="form-fieldset stopovers-section">
              <legend className="form-legend">Stopover Cities</legend>
              <p className="funnel-hint">
                Optional — add cities in order to draw a stopover route on the map.
              </p>

              {stopovers.length > 0 && (
                <ol className="stopover-list">
                  {stopovers.map((stop, idx) => (
                    <li key={stop.id} className="stopover-row">
                      <span className="stopover-index">{idx + 1}</span>
                      <span className="stopover-name">
                        {stop.name}
                        {!formCountryCodes.includes(stop.countryCode) && (
                          <span className="stopover-country-meta">
                            {' '}
                            · {allCountryNames.get(stop.countryCode) ?? stop.countryCode}
                          </span>
                        )}
                      </span>
                      <div className="stopover-row-actions">
                        <button
                          type="button"
                          className="stopover-move-btn"
                          aria-label={`Move ${stop.name} earlier`}
                          disabled={idx === 0}
                          onClick={() => moveStopover(idx, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="stopover-move-btn"
                          aria-label={`Move ${stop.name} later`}
                          disabled={idx === stopovers.length - 1}
                          onClick={() => moveStopover(idx, 1)}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="stopover-move-btn is-danger"
                          aria-label={`Remove ${stop.name}`}
                          onClick={() => removeStopover(stop.id)}
                        >
                          ×
                        </button>
                      </div>
                    </li>
                  ))}
                </ol>
              )}

              <div className="stopover-input-wrap">
                <label htmlFor={stopoverFieldId} className="visually-hidden">
                  Add a stopover city
                </label>
                <input
                  id={stopoverFieldId}
                  type="search"
                  className="field-input"
                  style={{ minHeight: '38px', padding: '0.4rem 0.65rem', fontSize: '0.875rem' }}
                  placeholder="Add city (e.g., Shanghai, Guilin, Hong Kong)..."
                  autoComplete="off"
                  value={stopoverQuery}
                  onFocus={() => setStopoverInputFocused(true)}
                  onBlur={() => {
                    // Delay slightly so clicks on suggestions register cleanly
                    window.setTimeout(() => setStopoverInputFocused(false), 160);
                  }}
                  onChange={(e) => {
                    setStopoverQuery(e.target.value);
                    setPickingCustomStopName(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent.isComposing && citySuggestions[0]) {
                      e.preventDefault();
                      handleAddCatalogCity(citySuggestions[0]);
                    }
                  }}
                />

                {(citySuggestions.length > 0 || (trimmedStopQuery && !hasExactCityMatch)) && (
                  <ul className="inline-picker-list stopover-suggestions">
                    {citySuggestions.map((city) => (
                      <li key={`${city.countryCode}-${city.name}`}>
                        <button
                          type="button"
                          className="inline-picker-option"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => handleAddCatalogCity(city)}
                        >
                          <span>{city.name}</span>
                          <span className="search-result-parent">
                            {allCountryNames.get(city.countryCode) ?? city.countryCode}
                          </span>
                        </button>
                      </li>
                    ))}

                    {trimmedStopQuery && !hasExactCityMatch && (
                      <li>
                        <button
                          type="button"
                          className="inline-picker-option is-custom-pin"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            setPickerOpen(false);
                            setPickingCustomStopName(trimmedStopQuery);
                          }}
                        >
                          <span>Place &ldquo;{trimmedStopQuery}&rdquo; on map</span>
                          <span className="search-result-parent">Click map</span>
                        </button>
                      </li>
                    )}
                  </ul>
                )}

                {pickingCustomStopName && (
                  <div className="custom-stop-active">
                    <span>Click on the map to pin &ldquo;{pickingCustomStopName}&rdquo;</span>
                    <button
                      type="button"
                      className="trip-action-btn"
                      onClick={() => setPickingCustomStopName(null)}
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </fieldset>

            <div className="field">
              <label className="field-label" htmlFor={notesFieldId}>
                Memories, notes, or photo album links{' '}
                <span className="field-optional">(optional)</span>
              </label>
              <textarea
                id={notesFieldId}
                name="notes"
                className="field-textarea"
                placeholder="Write trip highlights, people you traveled with, or paste links to your photo albums (https://...)"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          {/* Pinned footer — action buttons always visible without scrolling */}
          <footer className="panel-footer">
            {!isCollapsed && dirtyPromptVisible && (
              <div className="dirty-guard-slot" role="alert">
                <span id={dirtyMsgId}>Unsaved changes</span>
                <div style={{ display: 'flex', gap: '0.35rem' }}>
                  <button
                    type="button"
                    className="btn btn-danger-ghost"
                    style={{ minHeight: '30px', padding: '0.2rem 0.55rem', fontSize: '0.78rem' }}
                    onClick={onForceClose}
                  >
                    Discard
                  </button>
                  <button
                    ref={keepEditingBtnRef}
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: '30px', padding: '0.2rem 0.55rem', fontSize: '0.78rem' }}
                    aria-describedby={dirtyMsgId}
                    onClick={onDismissDirtyPrompt}
                  >
                    Keep editing
                  </button>
                </div>
              </div>
            )}

            <div className="form-actions">
              <button type="button" className="btn btn-secondary" onClick={handleCancelForm}>
                Cancel
              </button>
              <button type="submit" className="btn btn-primary">
                {mode === 'edit'
                  ? 'Save changes'
                  : formCountryCodes.length > 1
                    ? `Save trip (${formCountryCodes.length})`
                    : isVisited
                      ? 'Save trip'
                      : 'Mark as visited'}
              </button>
            </div>
          </footer>
        </form>
      )}
        </div>
      </div>

      <ConfirmDeleteModal
        open={tripPendingDelete !== null}
        title="Delete this trip?"
        description={tripPendingDelete ? buildDeleteDescription(tripPendingDelete) : ''}
        onConfirm={executeConfirmedDelete}
        onCancel={() => setTripPendingDelete(null)}
      />
    </>
  );
}
