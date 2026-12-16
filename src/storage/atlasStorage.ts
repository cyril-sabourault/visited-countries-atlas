import { isValidPartialDate, validateDateRange } from '../domain/date';
import type {
  AtlasPreferences,
  AtlasStorageV1,
  MapProjectionMode,
  PanelMode,
  PartialDate,
  TripRecord,
  TripStopover,
} from '../domain/types';

export const STORAGE_KEY = 'world-atlas:v1';

export const DEFAULT_PREFERENCES: AtlasPreferences = {
  panelMode: 'popover',
  showAntarctica: false,
  mapProjection: 'flat',
};

export interface LoadResult {
  data: AtlasStorageV1;
  warning: string | null;
}

export interface SaveResult {
  ok: boolean;
  warning: string | null;
}

export interface AtlasRepository {
  load(): LoadResult;
  save(data: AtlasStorageV1): SaveResult;
}

function isPanelMode(value: unknown): value is PanelMode {
  return value === 'popover' || value === 'side-panel';
}

export function isMapProjectionMode(value: unknown): value is MapProjectionMode {
  return value === 'flat' || value === 'globe';
}

function sanitizePartialDate(raw: unknown): PartialDate | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.year !== 'number' || !Number.isInteger(obj.year)) return undefined;

  const candidate: PartialDate = { year: obj.year };
  if (typeof obj.month === 'number' && Number.isInteger(obj.month)) {
    candidate.month = obj.month;
    if (typeof obj.day === 'number' && Number.isInteger(obj.day)) {
      candidate.day = obj.day;
    }
  }
  return isValidPartialDate(candidate) ? candidate : undefined;
}

function sanitizeCountryCodes(obj: Record<string, unknown>): string[] {
  const codes: string[] = [];
  if (Array.isArray(obj.countryCodes)) {
    for (const c of obj.countryCodes) {
      if (typeof c === 'string' && c.trim() && !codes.includes(c.trim())) {
        codes.push(c.trim());
      }
    }
  } else if (typeof obj.countryCode === 'string' && obj.countryCode.trim()) {
    // Seamless migration from single-country TripRecord format
    codes.push(obj.countryCode.trim());
  }
  return codes;
}

function sanitizeStopovers(raw: unknown): TripStopover[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const result: TripStopover[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.id === 'string' &&
      obj.id.trim() &&
      typeof obj.name === 'string' &&
      obj.name.trim() &&
      typeof obj.countryCode === 'string' &&
      obj.countryCode.trim() &&
      typeof obj.lon === 'number' &&
      Number.isFinite(obj.lon) &&
      typeof obj.lat === 'number' &&
      Number.isFinite(obj.lat)
    ) {
      result.push({
        id: obj.id,
        name: obj.name.trim(),
        countryCode: obj.countryCode.trim(),
        lon: obj.lon,
        lat: obj.lat,
      });
    }
  }
  return result.length > 0 ? result : undefined;
}

export function sanitizeTripRecord(raw: unknown): TripRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  if (typeof obj.id !== 'string' || !obj.id.trim()) return null;
  const countryCodes = sanitizeCountryCodes(obj);
  if (countryCodes.length === 0) return null;

  const startDate = sanitizePartialDate(obj.startDate);
  const rawEndDate = sanitizePartialDate(obj.endDate);
  const endDate =
    rawEndDate && !validateDateRange(startDate, rawEndDate) ? rawEndDate : undefined;
  const stopovers = sanitizeStopovers(obj.stopovers);

  const now = new Date().toISOString();
  return {
    id: obj.id,
    countryCodes,
    startDate,
    endDate,
    notes: typeof obj.notes === 'string' ? obj.notes : '',
    ...(stopovers ? { stopovers } : {}),
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : now,
  };
}

export function createEmptyStorage(): AtlasStorageV1 {
  return {
    schemaVersion: 1,
    trips: [],
    preferences: { ...DEFAULT_PREFERENCES },
  };
}

export interface AtlasExportPayload {
  schemaVersion: 1;
  exportedAt: string;
  trips: TripRecord[];
}

export function serializeAtlasExport(trips: TripRecord[]): string {
  const payload: AtlasExportPayload = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    trips,
  };
  return JSON.stringify(payload, null, 2);
}

export type AtlasImportResult =
  | { ok: true; trips: TripRecord[] }
  | { ok: false; error: string };

export function parseAtlasImport(rawJson: string): AtlasImportResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'The selected file is not valid JSON.' };
  }

  let rawTrips: unknown[];
  if (Array.isArray(parsed)) {
    rawTrips = parsed;
  } else if (
    parsed &&
    typeof parsed === 'object' &&
    Array.isArray((parsed as Record<string, unknown>).trips)
  ) {
    rawTrips = (parsed as Record<string, unknown>).trips as unknown[];
  } else {
    return {
      ok: false,
      error: 'Expected a JSON export file containing a "trips" array.',
    };
  }

  const seenIds = new Set<string>();
  const trips: TripRecord[] = [];

  for (let i = 0; i < rawTrips.length; i += 1) {
    const candidate = rawTrips[i];
    // Allow manually authored JSON trips without an id by assigning a deterministic fallback id
    const normalizedInput =
      candidate &&
      typeof candidate === 'object' &&
      (typeof (candidate as Record<string, unknown>).id !== 'string' ||
        !(candidate as Record<string, unknown>).id)
        ? { ...(candidate as Record<string, unknown>), id: `imported-${Date.now()}-${i}` }
        : candidate;

    const sanitized = sanitizeTripRecord(normalizedInput);
    if (!sanitized) continue;

    let uniqueId = sanitized.id;
    while (seenIds.has(uniqueId)) {
      uniqueId = `${sanitized.id}-${seenIds.size + 1}`;
    }
    seenIds.add(uniqueId);
    trips.push(uniqueId === sanitized.id ? sanitized : { ...sanitized, id: uniqueId });
  }

  if (rawTrips.length > 0 && trips.length === 0) {
    return {
      ok: false,
      error: 'No valid trip records were found in this JSON file.',
    };
  }

  return { ok: true, trips };
}

export function createLocalStorageRepository(
  storageOverride?: Pick<Storage, 'getItem' | 'setItem'>,
): AtlasRepository {
  const getStorage = (): Pick<Storage, 'getItem' | 'setItem'> | null => {
    if (storageOverride) return storageOverride;
    try {
      return typeof window !== 'undefined' ? window.localStorage : null;
    } catch {
      return null;
    }
  };

  return {
    load(): LoadResult {
      const storage = getStorage();
      if (!storage) {
        return {
          data: createEmptyStorage(),
          warning: 'Browser local storage is unavailable. Changes will only last for this session.',
        };
      }

      try {
        const raw = storage.getItem(STORAGE_KEY);
        if (!raw) {
          return { data: createEmptyStorage(), warning: null };
        }

        const parsed: unknown = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') {
          return {
            data: createEmptyStorage(),
            warning: 'Saved atlas data could not be read and was reset cleanly.',
          };
        }

        const record = parsed as Record<string, unknown>;
        const rawTrips = Array.isArray(record.trips) ? record.trips : [];
        const trips = rawTrips
          .map(sanitizeTripRecord)
          .filter((t): t is TripRecord => t !== null);

        const rawPrefs =
          record.preferences && typeof record.preferences === 'object'
            ? (record.preferences as Record<string, unknown>)
            : {};

        const preferences: AtlasPreferences = {
          panelMode: isPanelMode(rawPrefs.panelMode)
            ? rawPrefs.panelMode
            : DEFAULT_PREFERENCES.panelMode,
          ...(typeof rawPrefs.panelCollapsed === 'boolean'
            ? { panelCollapsed: rawPrefs.panelCollapsed }
            : {}),
          showAntarctica:
            typeof rawPrefs.showAntarctica === 'boolean'
              ? rawPrefs.showAntarctica
              : DEFAULT_PREFERENCES.showAntarctica,
          mapProjection: isMapProjectionMode(rawPrefs.mapProjection)
            ? rawPrefs.mapProjection
            : DEFAULT_PREFERENCES.mapProjection,
        };

        return {
          data: {
            schemaVersion: 1,
            trips,
            preferences,
          },
          warning: null,
        };
      } catch {
        return {
          data: createEmptyStorage(),
          warning: 'Could not load saved atlas data from this browser. Starting with a fresh session.',
        };
      }
    },

    save(data: AtlasStorageV1): SaveResult {
      const storage = getStorage();
      if (!storage) {
        return {
          ok: false,
          warning: 'Browser local storage is unavailable. Changes will only last for this session.',
        };
      }

      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(data));
        return { ok: true, warning: null };
      } catch {
        return {
          ok: false,
          warning: 'Could not save changes to browser local storage (storage may be restricted or full).',
        };
      }
    },
  };
}

export const defaultAtlasRepository = createLocalStorageRepository();
