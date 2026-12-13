import { describe, expect, it } from 'vitest';
import {
  classifySignInSync,
  haveTripsDiverged,
  mergeTrips,
  tripContentSignature,
} from './tripMerge';
import type { TripRecord } from './types';

function makeTrip(overrides: Partial<TripRecord> = {}): TripRecord {
  return {
    id: 'trip-1',
    countryCodes: ['JPN'],
    startDate: { year: 2024, month: 10, day: 12 },
    notes: 'Kyoto autumn leaves',
    createdAt: '2024-10-15T10:00:00.000Z',
    updatedAt: '2024-10-15T10:00:00.000Z',
    ...overrides,
  };
}

describe('tripMerge domain logic', () => {
  it('classifies empty, first-time upload, returning load, in-sync, and conflict states accurately', () => {
    const japan = makeTrip();
    const france = makeTrip({ id: 'trip-2', countryCodes: ['FRA'], notes: 'Paris spring' });

    expect(classifySignInSync([], [])).toBe('in-sync');
    expect(classifySignInSync([japan], [])).toBe('upload-local');
    expect(classifySignInSync([], [japan])).toBe('load-cloud');
    expect(classifySignInSync([japan], [makeTrip({ id: 'different-uuid' })])).toBe('in-sync');
    expect(classifySignInSync([japan], [france])).toBe('conflict');
    expect(
      classifySignInSync([japan], [makeTrip({ notes: 'Edited notes in cloud' })]),
    ).toBe('conflict');
  });

  it('produces identical signatures regardless of countryCodes order', () => {
    const a = makeTrip({ countryCodes: ['FRA', 'ITA', 'CHE'] });
    const b = makeTrip({ id: 'other-id', countryCodes: ['CHE', 'FRA', 'ITA'] });
    expect(tripContentSignature(a)).toBe(tripContentSignature(b));
    expect(haveTripsDiverged([a], [b])).toBe(false);
  });

  it('merges distinct local and cloud trips while deduplicating identical content signatures', () => {
    const cloudJapan = makeTrip({ id: 'cloud-jpn', countryCodes: ['JPN'] });
    const cloudItaly = makeTrip({
      id: 'cloud-ita',
      countryCodes: ['ITA'],
      notes: 'Rome & Florence',
    });
    const localDuplicateJapan = makeTrip({ id: 'local-jpn-dup', countryCodes: ['JPN'] });
    const localSpain = makeTrip({
      id: 'local-esp',
      countryCodes: ['ESP'],
      notes: 'Barcelona',
      stopovers: [
        { id: 's1', name: 'Barcelona', countryCode: 'ESP', lon: 2.173, lat: 41.385 },
      ],
    });

    const merged = mergeTrips([localDuplicateJapan, localSpain], [cloudJapan, cloudItaly]);
    expect(merged).toHaveLength(3);
    expect(merged.map((t) => t.id).sort()).toEqual(['cloud-ita', 'cloud-jpn', 'local-esp']);
  });

  it('prefers the newer updatedAt record when local and cloud share the same trip ID', () => {
    const olderCloud = makeTrip({
      id: 'shared-1',
      notes: 'Older cloud note',
      updatedAt: '2025-01-01T10:00:00.000Z',
    });
    const newerLocal = makeTrip({
      id: 'shared-1',
      notes: 'Newer local edit',
      updatedAt: '2025-01-02T10:00:00.000Z',
    });

    const mergedLocalWins = mergeTrips([newerLocal], [olderCloud]);
    expect(mergedLocalWins).toHaveLength(1);
    expect(mergedLocalWins[0].notes).toBe('Newer local edit');

    const newerCloud = makeTrip({
      id: 'shared-1',
      notes: 'Newer cloud edit',
      updatedAt: '2025-01-05T10:00:00.000Z',
    });
    const mergedCloudWins = mergeTrips([newerLocal], [newerCloud]);
    expect(mergedCloudWins).toHaveLength(1);
    expect(mergedCloudWins[0].notes).toBe('Newer cloud edit');
  });
});
