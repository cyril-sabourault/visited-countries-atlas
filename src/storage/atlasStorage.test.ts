import { describe, expect, it } from 'vitest';
import { createLocalStorageRepository, DEFAULT_PREFERENCES, STORAGE_KEY } from './atlasStorage';

function createMemoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
  };
}

describe('storage/atlasStorage', () => {
  it('defaults panelMode to popover and saves/restores multi-country trips & preferences', () => {
    expect(DEFAULT_PREFERENCES.panelMode).toBe('popover');

    const mem = createMemoryStorage();
    const repo = createLocalStorageRepository(mem);

    const saveRes = repo.save({
      schemaVersion: 1,
      trips: [
        {
          id: 't1',
          countryCodes: ['FR-20R', 'IT-88'],
          startDate: { year: 2024, month: 6 },
          notes: 'Corsica & Sardinia ferry hop https://example.com/islands',
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      preferences: {
        panelMode: 'side-panel',
        showAntarctica: true,
      },
    });

    expect(saveRes.ok).toBe(true);
    expect(saveRes.warning).toBeNull();

    const loaded = repo.load();
    expect(loaded.warning).toBeNull();
    expect(loaded.data.trips).toHaveLength(1);
    expect(loaded.data.trips[0].countryCodes).toEqual(['FR-20R', 'IT-88']);
    expect(loaded.data.preferences).toEqual({
      panelMode: 'side-panel',
      showAntarctica: true,
    });
  });

  it('migrates legacy single-country countryCode records into countryCodes seamlessly', () => {
    const mem = createMemoryStorage();
    mem.setItem(
      STORAGE_KEY,
      JSON.stringify({
        schemaVersion: 1,
        trips: [
          {
            id: 'legacy-1',
            countryCode: 'PT-20',
            startDate: { year: 2023 },
            notes: 'Legacy trip',
            createdAt: '2025-01-01T00:00:00Z',
            updatedAt: '2025-01-01T00:00:00Z',
          },
        ],
        preferences: { panelMode: 'popover', showAntarctica: false },
      }),
    );

    const repo = createLocalStorageRepository(mem);
    const loaded = repo.load();
    expect(loaded.data.trips).toHaveLength(1);
    expect(loaded.data.trips[0].countryCodes).toEqual(['PT-20']);
  });

  it('recovers gracefully from corrupted JSON without crashing', () => {
    const mem = createMemoryStorage();
    mem.setItem(STORAGE_KEY, '{not valid json!!!');
    const repo = createLocalStorageRepository(mem);

    const loaded = repo.load();
    expect(loaded.data.trips).toEqual([]);
    expect(loaded.data.preferences).toEqual(DEFAULT_PREFERENCES);
    expect(loaded.warning).toBeTruthy();
  });

  it('returns a gentle warning when storage throws on write', () => {
    const brokenStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const repo = createLocalStorageRepository(brokenStorage);

    const saveRes = repo.save({
      schemaVersion: 1,
      trips: [],
      preferences: DEFAULT_PREFERENCES,
    });
    expect(saveRes.ok).toBe(false);
    expect(saveRes.warning).toBeTruthy();
  });
});
