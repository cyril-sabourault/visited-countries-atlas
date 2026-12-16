export type PanelMode = 'popover' | 'side-panel';
export type MapProjectionMode = 'flat' | 'globe';

export interface PartialDate {
  year: number;
  month?: number; // 1..12 (only valid when year is present)
  day?: number;   // 1..31 (only valid when year & month are present)
}

export interface PartialDateDraft {
  year: string;
  month: string;
  day: string;
}

export interface TripStopover {
  id: string;
  name: string;
  countryCode: string; // Canonical ISO code where this stopover sits
  lon: number;         // Longitude (-180..180)
  lat: number;         // Latitude (-90..90)
}

export interface TripRecord {
  id: string;
  countryCodes: string[];     // One or more canonical ISO 3166-1 / ISO 3166-2 codes
  startDate?: PartialDate;    // Optional — undated visits allowed
  endDate?: PartialDate;      // Optional range end (>= startDate)
  notes: string;
  stopovers?: TripStopover[]; // Optional ordered stopover cities for route display
  createdAt: string;          // ISO-8601 timestamp
  updatedAt: string;          // ISO-8601 timestamp
}

export interface TripInput {
  countryCodes: string[];
  startDate?: PartialDate;
  endDate?: PartialDate;
  notes: string;
  stopovers?: TripStopover[];
}

export interface AtlasPreferences {
  panelMode: PanelMode;
  panelCollapsed?: boolean;
  showAntarctica: boolean;
  mapProjection: MapProjectionMode;
}

export interface SyncedAtlasPreferences {
  showAntarctica: boolean;
  mapProjection: MapProjectionMode;
}

export interface DeviceAtlasPreferences {
  panelMode: PanelMode;
  panelCollapsed?: boolean;
}

export interface AuthUser {
  uid: string;
  displayName: string | null;
  email: string | null;
  photoURL: string | null;
}

export type SyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'error';

export type ConflictResolutionStrategy = 'merge' | 'keep-cloud' | 'replace-cloud';

export interface PendingSyncConflict {
  user: AuthUser;
  localTrips: TripRecord[];
  cloudTrips: TripRecord[];
  cloudSettings: SyncedAtlasPreferences | null;
}

export interface AtlasStorageV1 {
  schemaVersion: 1;
  trips: TripRecord[];
  preferences: AtlasPreferences;
}

export type SortDirection = 'desc' | 'asc';
