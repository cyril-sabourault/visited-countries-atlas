import { useId, type RefObject } from 'react';
import {
  daysInMonth,
  MAX_YEAR,
  MIN_YEAR,
  MONTH_NAMES,
  parsePartialDateDraft,
} from '../domain/date';
import type { PartialDateDraft } from '../domain/types';

export interface DateFunnelErrors {
  start?: string;
  end?: string;
  range?: string;
}

interface DateFunnelInputProps {
  startDraft: PartialDateDraft;
  endDraft: PartialDateDraft;
  showEndDate: boolean;
  errors: DateFunnelErrors;
  startYearRef?: RefObject<HTMLInputElement | null>;
  endYearRef?: RefObject<HTMLInputElement | null>;
  onStartChange: (next: PartialDateDraft) => void;
  onEndChange: (next: PartialDateDraft) => void;
  onShowEndDateChange: (show: boolean) => void;
  onStartBlur: () => void;
  onEndBlur: () => void;
}

function isCompleteValidYear(yearStr: string): number | null {
  const trimmed = yearStr.trim();
  if (!/^\d{4}$/.test(trimmed)) return null;
  const n = Number(trimmed);
  if (n < MIN_YEAR || n > MAX_YEAR) return null;
  return n;
}

export function DateFunnelInput({
  startDraft,
  endDraft,
  showEndDate,
  errors,
  startYearRef,
  endYearRef,
  onStartChange,
  onEndChange,
  onShowEndDateChange,
  onStartBlur,
  onEndBlur,
}: DateFunnelInputProps) {
  const uid = useId();

  const startYearNum = isCompleteValidYear(startDraft.year);
  const startMonthNum = startDraft.month ? Number(startDraft.month) : null;
  const startMaxDays =
    startYearNum && startMonthNum ? daysInMonth(startYearNum, startMonthNum) : 31;

  const endYearNum = isCompleteValidYear(endDraft.year);
  const endMonthNum = endDraft.month ? Number(endDraft.month) : null;
  const endMaxDays =
    endYearNum && endMonthNum ? daysInMonth(endYearNum, endMonthNum) : 31;

  const handleStartYearChange = (raw: string) => {
    const cleaned = raw.replace(/[^\d]/g, '').slice(0, 4);
    const validYear = isCompleteValidYear(cleaned);
    if (!validYear) {
      onStartChange({ year: cleaned, month: '', day: '' });
      if (showEndDate && !cleaned) {
        onShowEndDateChange(false);
        onEndChange({ year: '', month: '', day: '' });
      }
      return;
    }
    // Keep existing month/day if still valid in the new year (e.g., leap year check)
    let nextDay = startDraft.day;
    if (startDraft.month && nextDay) {
      const maxD = daysInMonth(validYear, Number(startDraft.month));
      if (Number(nextDay) > maxD) nextDay = '';
    }
    onStartChange({ year: cleaned, month: startDraft.month, day: nextDay });
  };

  const handleStartMonthChange = (month: string) => {
    if (!month) {
      onStartChange({ ...startDraft, month: '', day: '' });
      return;
    }
    let nextDay = startDraft.day;
    if (startYearNum && nextDay) {
      const maxD = daysInMonth(startYearNum, Number(month));
      if (Number(nextDay) > maxD) nextDay = '';
    }
    onStartChange({ ...startDraft, month, day: nextDay });
  };

  const handleEndYearChange = (raw: string) => {
    const cleaned = raw.replace(/[^\d]/g, '').slice(0, 4);
    const validYear = isCompleteValidYear(cleaned);
    if (!validYear) {
      onEndChange({ year: cleaned, month: '', day: '' });
      return;
    }
    let nextDay = endDraft.day;
    if (endDraft.month && nextDay) {
      const maxD = daysInMonth(validYear, Number(endDraft.month));
      if (Number(nextDay) > maxD) nextDay = '';
    }
    onEndChange({ year: cleaned, month: endDraft.month, day: nextDay });
  };

  const handleEndMonthChange = (month: string) => {
    if (!month) {
      onEndChange({ ...endDraft, month: '', day: '' });
      return;
    }
    let nextDay = endDraft.day;
    if (endYearNum && nextDay) {
      const maxD = daysInMonth(endYearNum, Number(month));
      if (Number(nextDay) > maxD) nextDay = '';
    }
    onEndChange({ ...endDraft, month, day: nextDay });
  };

  const startErrorId = `${uid}-start-error`;
  const endErrorId = `${uid}-end-error`;
  const hasStartValid = Boolean(parsePartialDateDraft(startDraft).value);

  return (
    <fieldset className="form-fieldset">
      <legend className="form-legend">Visit Date</legend>
      <p className="funnel-hint">
        Optional — start with a year, then optionally narrow to month, day, or a date range.
      </p>

      <div className="funnel-row">
        <div className="field">
          <label className="field-label" htmlFor={`${uid}-start-year`}>
            Year <span className="field-optional">(optional)</span>
          </label>
          <input
            ref={startYearRef}
            id={`${uid}-start-year`}
            name="startYear"
            type="text"
            inputMode="numeric"
            maxLength={4}
            placeholder="YYYY"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            className="field-input"
            value={startDraft.year}
            aria-invalid={Boolean(errors.start) || undefined}
            aria-describedby={errors.start ? startErrorId : undefined}
            onChange={(e) => handleStartYearChange(e.target.value)}
            onBlur={onStartBlur}
          />
        </div>

        {startYearNum !== null && (
          <div className="field">
            <label className="field-label" htmlFor={`${uid}-start-month`}>
              Month <span className="field-optional">(opt.)</span>
            </label>
            <select
              id={`${uid}-start-month`}
              name="startMonth"
              className="field-select"
              value={startDraft.month}
              onChange={(e) => handleStartMonthChange(e.target.value)}
              onBlur={onStartBlur}
            >
              <option value="">Any / skip</option>
              {MONTH_NAMES.map((name, idx) => (
                <option key={name} value={String(idx + 1)}>
                  {name}
                </option>
              ))}
            </select>
          </div>
        )}

        {startYearNum !== null && startMonthNum !== null && (
          <div className="field">
            <label className="field-label" htmlFor={`${uid}-start-day`}>
              Day <span className="field-optional">(opt.)</span>
            </label>
            <select
              id={`${uid}-start-day`}
              name="startDay"
              className="field-select"
              value={startDraft.day}
              onChange={(e) => onStartChange({ ...startDraft, day: e.target.value })}
              onBlur={onStartBlur}
            >
              <option value="">Any / skip</option>
              {Array.from({ length: startMaxDays }, (_, i) => i + 1).map((day) => (
                <option key={day} value={String(day)}>
                  {day}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {errors.start && (
        <p id={startErrorId} className="field-error" role="alert" aria-live="polite">
          {errors.start}
        </p>
      )}

      {hasStartValid && !showEndDate && (
        <div className="range-toggle-row">
          <button
            type="button"
            className="range-toggle-btn"
            onClick={() => {
              onShowEndDateChange(true);
              if (!endDraft.year && startDraft.year) {
                onEndChange({ year: startDraft.year, month: '', day: '' });
              }
            }}
          >
            + Add end date (date range)
          </button>
        </div>
      )}

      {showEndDate && (
        <div className="end-date-section">
          <div className="end-date-header">
            <span className="end-date-title">End Date</span>
            <button
              type="button"
              className="trip-action-btn"
              onClick={() => {
                onShowEndDateChange(false);
                onEndChange({ year: '', month: '', day: '' });
              }}
            >
              Remove range
            </button>
          </div>

          <div className="funnel-row">
            <div className="field">
              <label className="field-label" htmlFor={`${uid}-end-year`}>
                End year
              </label>
              <input
                ref={endYearRef}
                id={`${uid}-end-year`}
                name="endYear"
                type="text"
                inputMode="numeric"
                maxLength={4}
                placeholder={startDraft.year || 'YYYY'}
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className="field-input"
                value={endDraft.year}
                aria-invalid={Boolean(errors.end || errors.range) || undefined}
                aria-describedby={errors.end || errors.range ? endErrorId : undefined}
                onChange={(e) => handleEndYearChange(e.target.value)}
                onBlur={onEndBlur}
              />
            </div>

            {endYearNum !== null && (
              <div className="field">
                <label className="field-label" htmlFor={`${uid}-end-month`}>
                  End month
                </label>
                <select
                  id={`${uid}-end-month`}
                  name="endMonth"
                  className="field-select"
                  value={endDraft.month}
                  onChange={(e) => handleEndMonthChange(e.target.value)}
                  onBlur={onEndBlur}
                >
                  <option value="">Any / skip</option>
                  {MONTH_NAMES.map((name, idx) => (
                    <option key={name} value={String(idx + 1)}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {endYearNum !== null && endMonthNum !== null && (
              <div className="field">
                <label className="field-label" htmlFor={`${uid}-end-day`}>
                  End day
                </label>
                <select
                  id={`${uid}-end-day`}
                  name="endDay"
                  className="field-select"
                  value={endDraft.day}
                  onChange={(e) => onEndChange({ ...endDraft, day: e.target.value })}
                  onBlur={onEndBlur}
                >
                  <option value="">Any / skip</option>
                  {Array.from({ length: endMaxDays }, (_, i) => i + 1).map((day) => (
                    <option key={day} value={String(day)}>
                      {day}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {(errors.end || errors.range) && (
            <p id={endErrorId} className="field-error" role="alert" aria-live="polite">
              {errors.end || errors.range}
            </p>
          )}
        </div>
      )}
    </fieldset>
  );
}
