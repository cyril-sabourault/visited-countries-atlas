import { describe, expect, it } from 'vitest';
import {
  compareTripsChronologically,
  daysInMonth,
  formatTripDate,
  parsePartialDateDraft,
  validateDateRange,
} from './date';
import type { TripRecord } from './types';

function makeTrip(partial: Partial<TripRecord> & { id: string }): TripRecord {
  return {
    countryCodes: ['JPN'],
    notes: '',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

describe('domain/date', () => {
  it('computes exact days in month including leap years', () => {
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2023, 2)).toBe(28);
    expect(daysInMonth(2025, 4)).toBe(30);
    expect(daysInMonth(2025, 12)).toBe(31);
  });

  it('parses progressive funnel drafts (blank, year, year+month, exact date)', () => {
    expect(parsePartialDateDraft({ year: '', month: '', day: '' })).toEqual({ value: undefined });
    expect(parsePartialDateDraft({ year: '2022', month: '', day: '' })).toEqual({
      value: { year: 2022 },
    });
    expect(parsePartialDateDraft({ year: '2022', month: '7', day: '' })).toEqual({
      value: { year: 2022, month: 7 },
    });
    expect(parsePartialDateDraft({ year: '2024', month: '2', day: '29' })).toEqual({
      value: { year: 2024, month: 2, day: 29 },
    });
  });

  it('rejects invalid funnel combinations and invalid calendar days', () => {
    expect(parsePartialDateDraft({ year: '202', month: '', day: '' }).error).toBeTruthy();
    expect(parsePartialDateDraft({ year: '', month: '5', day: '' }).error).toBeTruthy();
    expect(parsePartialDateDraft({ year: '2023', month: '2', day: '29' }).error).toContain('28');
  });

  it('validates date ranges across exact and mixed precisions', () => {
    expect(validateDateRange({ year: 2024, month: 5, day: 10 }, { year: 2024, month: 5, day: 18 })).toBeUndefined();
    expect(validateDateRange({ year: 2024, month: 5, day: 10 }, { year: 2024, month: 5, day: 9 })).toBeTruthy();
    expect(validateDateRange({ year: 2024 }, { year: 2023 })).toBeTruthy();
    expect(validateDateRange(undefined, { year: 2024 })).toBeTruthy();
  });

  it('sorts trips chronologically with undated trips always at the end', () => {
    const trips = [
      makeTrip({ id: 'undated', startDate: undefined, createdAt: '2026-05-01T00:00:00Z' }),
      makeTrip({ id: 'y2019', startDate: { year: 2019 } }),
      makeTrip({ id: 'oct2024', startDate: { year: 2024, month: 10, day: 12 } }),
      makeTrip({ id: 'may2024', startDate: { year: 2024, month: 5 } }),
    ];

    const desc = [...trips].sort((a, b) => compareTripsChronologically(a, b, 'desc'));
    expect(desc.map((t) => t.id)).toEqual(['oct2024', 'may2024', 'y2019', 'undated']);

    const asc = [...trips].sort((a, b) => compareTripsChronologically(a, b, 'asc'));
    expect(asc.map((t) => t.id)).toEqual(['y2019', 'may2024', 'oct2024', 'undated']);
  });

  it('formats dates and ranges cleanly', () => {
    expect(formatTripDate(undefined)).toBe('Date not set');
    expect(formatTripDate({ year: 2018 })).toBe('2018');
    expect(formatTripDate({ year: 2022, month: 7 })).toBe('Jul 2022');
    expect(formatTripDate({ year: 2024, month: 10, day: 12 })).toBe('Oct 12, 2024');
    expect(
      formatTripDate({ year: 2024, month: 10, day: 12 }, { year: 2024, month: 10, day: 20 }),
    ).toBe('Oct 12–20, 2024');
    expect(
      formatTripDate({ year: 2023, month: 12, day: 28 }, { year: 2024, month: 1, day: 4 }),
    ).toBe('Dec 28, 2023 – Jan 4, 2024');
  });
});
