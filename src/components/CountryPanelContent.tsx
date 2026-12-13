import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  formatTripDate,
  parsePartialDateDraft,
  partialDateToDraft,
  validateDateRange,
} from '../domain/date';
import type { PartialDateDraft, TripRecord } from '../domain/types';
import { getNormalizedCountries, type ProjectedCountry } from '../map/worldData';
import { useAtlas } from '../state/AtlasContext';
import { tokenizeTextWithLinks } from '../utils/linkify';
import { DateFunnelInput, type DateFunnelErrors } from './DateFunnelInput';

interface CountryPanelContentProps {
  countries: ProjectedCountry[];
  headingId: string;
  headingLevel?: 1 | 2;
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
  dirtyPromptVisible,
  onDirtyChange,
  onDismissDirtyPrompt,
  onRequestClose,
  onForceClose,
}: CountryPanelContentProps) {
  const { worldMap, tripsByCountry, addTrip, updateTrip, deleteTrip, selectCountry } = useAtlas();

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
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [formCountryCodes, setFormCountryCodes] = useState<string[]>(() =>
    countries.map((c) => c.code),
  );
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');

  const [startDraft, setStartDraft] = useState<PartialDateDraft>(EMPTY_DRAFT);
  const [endDraft, setEndDraft] = useState<PartialDateDraft>(EMPTY_DRAFT);
  const [showEndDate, setShowEndDate] = useState(false);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<DateFunnelErrors>({});

  const initialFormSnapshot = useRef({
    countryCodes: countries.map((c) => c.code),
    startDraft: EMPTY_DRAFT,
    endDraft: EMPTY_DRAFT,
    notes: '',
  });

  const startYearRef = useRef<HTMLInputElement | null>(null);
  const endYearRef = useRef<HTMLInputElement | null>(null);
  const keepEditingBtnRef = useRef<HTMLButtonElement | null>(null);
  const notesFieldId = useId();
  const dirtyMsgId = useId();

  // Reset form & mode whenever the user switches to a different country selection
  useEffect(() => {
    const codes = countries.map((c) => c.code);
    const singleTrips = codes.length === 1 ? tripsByCountry.get(codes[0]) ?? [] : [];
    setMode(codes.length === 1 && singleTrips.length > 0 ? 'memory' : 'add');
    setEditingTripId(null);
    setConfirmDeleteId(null);
    setFormCountryCodes(codes);
    setPickerOpen(false);
    setPickerQuery('');
    setStartDraft(EMPTY_DRAFT);
    setEndDraft(EMPTY_DRAFT);
    setShowEndDate(false);
    setNotes('');
    setErrors({});
    initialFormSnapshot.current = {
      countryCodes: codes,
      startDraft: EMPTY_DRAFT,
      endDraft: EMPTY_DRAFT,
      notes: '',
    };
    onDirtyChange(false);
    onDismissDirtyPrompt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionKey]);

  const pickerMatches = useMemo(() => {
    if (!pickerOpen) return [];
    const q = normalizeQuery(pickerQuery);
    const available = worldMap.countries.filter((c) => !formCountryCodes.includes(c.code));
    if (!q) return available.slice(0, 8);
    return available
      .filter((c) => c.searchKey.includes(q))
      .slice(0, 8);
  }, [formCountryCodes, pickerOpen, pickerQuery, worldMap.countries]);

  const isDirty =
    mode !== 'memory' &&
    (!codesEqual(formCountryCodes, initialFormSnapshot.current.countryCodes) ||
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
    setConfirmDeleteId(null);
    setFormCountryCodes(codes);
    setPickerOpen(false);
    setPickerQuery('');
    setStartDraft(EMPTY_DRAFT);
    setEndDraft(EMPTY_DRAFT);
    setShowEndDate(false);
    setNotes('');
    setErrors({});
    initialFormSnapshot.current = {
      countryCodes: codes,
      startDraft: EMPTY_DRAFT,
      endDraft: EMPTY_DRAFT,
      notes: '',
    };
    onDismissDirtyPrompt();
  };

  const openEditForm = (trip: TripRecord) => {
    const sDraft = partialDateToDraft(trip.startDate);
    const eDraft = partialDateToDraft(trip.endDate);
    setMode('edit');
    setEditingTripId(trip.id);
    setConfirmDeleteId(null);
    setFormCountryCodes([...trip.countryCodes]);
    setPickerOpen(false);
    setPickerQuery('');
    setStartDraft(sDraft);
    setEndDraft(eDraft);
    setShowEndDate(Boolean(trip.endDate));
    setNotes(trip.notes);
    setErrors({});
    initialFormSnapshot.current = {
      countryCodes: [...trip.countryCodes],
      startDraft: sDraft,
      endDraft: eDraft,
      notes: trip.notes,
    };
    onDismissDirtyPrompt();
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
      });
    } else {
      addTrip({
        countryCodes: targetCodes,
        startDate: parsedStart.value,
        endDate: parsedEnd.value,
        notes,
      });
    }

    setErrors({});
    setEditingTripId(null);
    setMode('memory');
    onDirtyChange(false);
    onDismissDirtyPrompt();
  };

  const handleDeleteRequest = (trip: TripRecord) => {
    if (trip.notes.trim().length > 0 || trip.countryCodes.length > 1) {
      setConfirmDeleteId(trip.id);
      return;
    }
    executeDelete(trip.id);
  };

  const executeDelete = (tripId: string) => {
    const remaining = trips.length - 1;
    deleteTrip(tripId);
    setConfirmDeleteId(null);
    if (remaining === 0) {
      openAddForm();
    }
  };

  const handleCancelForm = () => {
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

  const HeadingTag = headingLevel === 1 ? 'h1' : 'h2';
  const headerTitle = isMultiSelection
    ? `Multi-Country Trip (${countries.length})`
    : primaryCountry.name;

  return (
    <>
      <header className="panel-header">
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
      </header>

      {mode === 'memory' && isVisited ? (
        <div className="panel-body">
          <div className="memory-toolbar">
            <span className="memory-count">
              {trips.length} {trips.length === 1 ? 'trip recorded' : 'trips recorded'}
            </span>
            <button type="button" className="btn btn-primary" onClick={openAddForm}>
              + Add trip
            </button>
          </div>

          <ul className="trip-list">
            {trips.map((trip) => (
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
                      onClick={() => handleDeleteRequest(trip)}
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

                {trip.notes ? (
                  <LinkedNotes text={trip.notes} />
                ) : (
                  <p className="trip-card-empty">No notes recorded for this visit.</p>
                )}

                {confirmDeleteId === trip.id && (
                  <div className="inline-confirm" role="alert">
                    <p className="inline-confirm-text">
                      {trip.countryCodes.length > 1
                        ? `Delete this shared trip across ${trip.countryCodes.length} destinations?`
                        : 'Delete this trip and its notes?'}
                      {trips.length === 1 && trip.countryCodes.length === 1
                        ? ` This will also unmark ${primaryCountry.name} as visited.`
                        : ''}
                    </p>
                    <div className="inline-confirm-actions">
                      <button
                        type="button"
                        className="btn btn-danger"
                        onClick={() => executeDelete(trip.id)}
                      >
                        Delete trip
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary"
                        autoFocus
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Keep
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <form className="trip-form-shell" onSubmit={handleSubmit} noValidate>
          <div className="trip-form-scroll">
            {/* Countries included in this trip (supports multi-country trips visually without keyboard) */}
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
            {dirtyPromptVisible && (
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
    </>
  );
}
