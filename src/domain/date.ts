import type { PartialDate, PartialDateDraft, SortDirection, TripRecord } from './types';

export const MIN_YEAR = 1900;
export const MAX_YEAR = new Date().getFullYear() + 10;

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const MONTH_SHORT_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export function daysInMonth(year: number, month: number): number {
  if (month < 1 || month > 12) return 31;
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidPartialDate(date: PartialDate | undefined): boolean {
  if (!date) return true;
  if (!Number.isInteger(date.year) || date.year < MIN_YEAR || date.year > MAX_YEAR) {
    return false;
  }
  if (date.month !== undefined) {
    if (!Number.isInteger(date.month) || date.month < 1 || date.month > 12) {
      return false;
    }
  } else if (date.day !== undefined) {
    return false;
  }
  if (date.day !== undefined && date.month !== undefined) {
    const maxDay = daysInMonth(date.year, date.month);
    if (!Number.isInteger(date.day) || date.day < 1 || date.day > maxDay) {
      return false;
    }
  }
  return true;
}

export function partialDateToDraft(date?: PartialDate): PartialDateDraft {
  if (!date) {
    return { year: '', month: '', day: '' };
  }
  return {
    year: String(date.year),
    month: date.month !== undefined ? String(date.month) : '',
    day: date.day !== undefined ? String(date.day) : '',
  };
}

export interface DraftValidationResult {
  value?: PartialDate;
  error?: string;
  field?: 'year' | 'month' | 'day';
}

export function parsePartialDateDraft(draft: PartialDateDraft): DraftValidationResult {
  const yearStr = draft.year.trim();
  const monthStr = draft.month.trim();
  const dayStr = draft.day.trim();

  if (!yearStr) {
    if (monthStr || dayStr) {
      return {
        error: 'Enter a 4-digit year before selecting a month or day.',
        field: 'year',
      };
    }
    return { value: undefined };
  }

  if (!/^\d{4}$/.test(yearStr)) {
    return {
      error: `Enter a 4-digit year between ${MIN_YEAR} and ${MAX_YEAR}.`,
      field: 'year',
    };
  }

  const year = Number(yearStr);
  if (year < MIN_YEAR || year > MAX_YEAR) {
    return {
      error: `Year must be between ${MIN_YEAR} and ${MAX_YEAR}.`,
      field: 'year',
    };
  }

  if (!monthStr) {
    if (dayStr) {
      return {
        error: 'Select a month before selecting a day.',
        field: 'month',
      };
    }
    return { value: { year } };
  }

  const month = Number(monthStr);
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return {
      error: 'Select a valid month.',
      field: 'month',
    };
  }

  if (!dayStr) {
    return { value: { year, month } };
  }

  const day = Number(dayStr);
  const maxDay = daysInMonth(year, month);
  if (!Number.isInteger(day) || day < 1 || day > maxDay) {
    return {
      error: `${MONTH_NAMES[month - 1]} ${year} has ${maxDay} days.`,
      field: 'day',
    };
  }

  return { value: { year, month, day } };
}

/**
 * Compares two PartialDates at their overlapping precision to check range validity.
 * Returns < 0 if a < b, 0 if equal at shared precision, > 0 if a > b.
 */
export function comparePartialDatesAtSharedPrecision(a: PartialDate, b: PartialDate): number {
  if (a.year !== b.year) return a.year - b.year;
  if (a.month !== undefined && b.month !== undefined) {
    if (a.month !== b.month) return a.month - b.month;
    if (a.day !== undefined && b.day !== undefined) {
      return a.day - b.day;
    }
  }
  return 0;
}

export function validateDateRange(
  start?: PartialDate,
  end?: PartialDate,
): string | undefined {
  if (!end) return undefined;
  if (!start) {
    return 'Enter a start date before adding an end date.';
  }
  if (comparePartialDatesAtSharedPrecision(end, start) < 0) {
    return 'End date cannot be earlier than the start date.';
  }
  return undefined;
}

/**
 * Deterministic chronological comparison of two PartialDates (ascending: earlier < later).
 * Within the same year or month, more specific dates sort cleanly alongside coarser ones.
 */
export function comparePartialDates(a: PartialDate, b: PartialDate): number {
  if (a.year !== b.year) return a.year - b.year;
  const aMonth = a.month ?? 0;
  const bMonth = b.month ?? 0;
  if (aMonth !== bMonth) return aMonth - bMonth;
  const aDay = a.day ?? 0;
  const bDay = b.day ?? 0;
  return aDay - bDay;
}

/**
 * Sorts trips chronologically. Undated trips ALWAYS sort after dated trips
 * so they can be cleanly grouped at the end under "Date not set".
 */
export function compareTripsChronologically(
  a: TripRecord,
  b: TripRecord,
  direction: SortDirection = 'desc',
): number {
  const aHasDate = Boolean(a.startDate);
  const bHasDate = Boolean(b.startDate);

  if (aHasDate && !bHasDate) return -1;
  if (!aHasDate && bHasDate) return 1;

  if (!aHasDate && !bHasDate) {
    // Both undated: newest created first for predictability
    return b.createdAt.localeCompare(a.createdAt);
  }

  const startCmp = comparePartialDates(a.startDate!, b.startDate!);
  if (startCmp !== 0) {
    return direction === 'desc' ? -startCmp : startCmp;
  }

  if (a.endDate && b.endDate) {
    const endCmp = comparePartialDates(a.endDate, b.endDate);
    if (endCmp !== 0) {
      return direction === 'desc' ? -endCmp : endCmp;
    }
  } else if (a.endDate !== b.endDate) {
    const presenceCmp = a.endDate ? 1 : -1;
    return direction === 'desc' ? -presenceCmp : presenceCmp;
  }

  const createdCmp = a.createdAt.localeCompare(b.createdAt);
  return direction === 'desc' ? -createdCmp : createdCmp;
}

export function formatPartialDate(date: PartialDate): string {
  if (date.month === undefined) {
    return String(date.year);
  }
  const monthLabel = MONTH_SHORT_NAMES[date.month - 1];
  if (date.day === undefined) {
    return `${monthLabel} ${date.year}`;
  }
  return `${monthLabel} ${date.day}, ${date.year}`;
}

export function formatTripDate(start?: PartialDate, end?: PartialDate): string {
  if (!start) return 'Date not set';
  if (!end) return formatPartialDate(start);

  // Compact range formatting when sharing year/month
  if (
    start.year === end.year &&
    start.month !== undefined &&
    end.month !== undefined
  ) {
    if (start.month === end.month && start.day !== undefined && end.day !== undefined) {
      if (start.day === end.day) {
        return formatPartialDate(start);
      }
      return `${MONTH_SHORT_NAMES[start.month - 1]} ${start.day}–${end.day}, ${start.year}`;
    }
    if (start.day !== undefined && end.day !== undefined) {
      return `${MONTH_SHORT_NAMES[start.month - 1]} ${start.day} – ${MONTH_SHORT_NAMES[end.month - 1]} ${end.day}, ${start.year}`;
    }
    if (start.day === undefined && end.day === undefined) {
      if (start.month === end.month) {
        return formatPartialDate(start);
      }
      return `${MONTH_SHORT_NAMES[start.month - 1]}–${MONTH_SHORT_NAMES[end.month - 1]} ${start.year}`;
    }
  }

  const startStr = formatPartialDate(start);
  const endStr = formatPartialDate(end);
  if (startStr === endStr) return startStr;
  return `${startStr} – ${endStr}`;
}
