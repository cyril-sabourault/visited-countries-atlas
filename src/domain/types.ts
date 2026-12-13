export type PanelMode = 'popover' | 'side-panel' | 'modal';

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

export interface TripRecord {
  id: string;
  countryCodes: string[];  // One or more canonical ISO 3166-1 / ISO 3166-2 codes
  startDate?: PartialDate; // Optional — undated visits allowed
  endDate?: PartialDate;   // Optional range end (>= startDate)
  notes: string;
  createdAt: string;       // ISO-8601 timestamp
  updatedAt: string;       // ISO-8601 timestamp
}

export interface TripInput {
  countryCodes: string[];
  startDate?: PartialDate;
  endDate?: PartialDate;
  notes: string;
}

export interface AtlasPreferences {
  panelMode: PanelMode;
  showAntarctica: boolean;
}

export interface AtlasStorageV1 {
  schemaVersion: 1;
  trips: TripRecord[];
  preferences: AtlasPreferences;
}

export type SortDirection = 'desc' | 'asc';
