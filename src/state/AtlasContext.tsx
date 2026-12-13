import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { compareTripsChronologically } from '../domain/date';
import type {
  AtlasPreferences,
  AtlasStorageV1,
  PanelMode,
  TripInput,
  TripRecord,
} from '../domain/types';
import { getProjectedWorldMap, type ProjectedCountry, type ProjectedWorldMap } from '../map/worldData';
import { defaultAtlasRepository, type AtlasRepository } from '../storage/atlasStorage';
import type { AnchorBounds } from '../utils/popoverPosition';

export interface FocusRequest {
  countryCodes: string[];
  seq: number;
}

interface AtlasContextValue {
  worldMap: ProjectedWorldMap;
  trips: TripRecord[];
  tripsByCountry: Map<string, TripRecord[]>;
  visitedCodes: Set<string>;
  visitedVisibleCount: number;
  preferences: AtlasPreferences;
  selectedCountryCodes: string[];
  selectedCountries: ProjectedCountry[];
  selectedCountry: ProjectedCountry | null;
  panelOpen: boolean;
  multiSelectActive: boolean;
  panelDirty: boolean;
  anchorBounds: AnchorBounds | null;
  allTripsOpen: boolean;
  settingsOpen: boolean;
  storageWarning: string | null;
  focusRequest: FocusRequest | null;
  selectCountry: (countryCode: string, anchor?: AnchorBounds | null, shouldFocusMap?: boolean) => void;
  selectCountriesAndFocus: (countryCodes: string[]) => void;
  toggleCountryInMultiSelect: (countryCode: string) => void;
  startMultiSelect: (countryCode: string) => void;
  openPanelForSelection: () => void;
  clearMultiSelect: () => void;
  updateAnchorBounds: (anchor: AnchorBounds | null) => void;
  setPanelDirty: (dirty: boolean) => void;
  closeCountryPanel: () => void;
  dismissPanelOnMapMove: () => void;
  addTrip: (input: TripInput) => TripRecord;
  updateTrip: (tripId: string, patch: TripInput) => void;
  deleteTrip: (tripId: string) => void;
  setPanelMode: (mode: PanelMode) => void;
  setShowAntarctica: (show: boolean) => void;
  setAllTripsOpen: (open: boolean) => void;
  setSettingsOpen: (open: boolean) => void;
  dismissStorageWarning: () => void;
}

const AtlasContext = createContext<AtlasContextValue | null>(null);

function generateTripId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `trip-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function dedupeCodes(codes: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const c of codes) {
    if (c && !seen.has(c)) {
      seen.add(c);
      out.push(c);
    }
  }
  return out;
}

interface AtlasProviderProps {
  repository?: AtlasRepository;
  children: ReactNode;
}

export function AtlasProvider({
  repository = defaultAtlasRepository,
  children,
}: AtlasProviderProps) {
  const initialLoadRef = useRef<ReturnType<AtlasRepository['load']> | null>(null);
  if (!initialLoadRef.current) {
    initialLoadRef.current = repository.load();
  }

  const [trips, setTrips] = useState<TripRecord[]>(() => initialLoadRef.current!.data.trips);
  const [preferences, setPreferences] = useState<AtlasPreferences>(
    () => initialLoadRef.current!.data.preferences,
  );
  const [storageWarning, setStorageWarning] = useState<string | null>(
    () => initialLoadRef.current!.warning,
  );

  const [selectedCountryCodes, setSelectedCountryCodes] = useState<string[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [multiSelectActive, setMultiSelectActive] = useState(false);
  const [panelDirty, setPanelDirty] = useState(false);
  const [anchorBounds, setAnchorBounds] = useState<AnchorBounds | null>(null);
  const [allTripsOpen, setAllTripsOpenState] = useState(false);
  const [settingsOpen, setSettingsOpenState] = useState(false);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);

  const persist = useCallback(
    (nextTrips: TripRecord[], nextPreferences: AtlasPreferences) => {
      const payload: AtlasStorageV1 = {
        schemaVersion: 1,
        trips: nextTrips,
        preferences: nextPreferences,
      };
      const result = repository.save(payload);
      if (result.warning) {
        setStorageWarning(result.warning);
      }
    },
    [repository],
  );

  const worldMap = useMemo(
    () => getProjectedWorldMap(preferences.showAntarctica),
    [preferences.showAntarctica],
  );

  const tripsByCountry = useMemo(() => {
    const map = new Map<string, TripRecord[]>();
    for (const trip of trips) {
      for (const code of trip.countryCodes) {
        const list = map.get(code);
        if (list) {
          list.push(trip);
        } else {
          map.set(code, [trip]);
        }
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => compareTripsChronologically(a, b, 'desc'));
    }
    return map;
  }, [trips]);

  const visitedCodes = useMemo(() => new Set(tripsByCountry.keys()), [tripsByCountry]);

  const visitedVisibleCount = useMemo(() => {
    let count = 0;
    for (const code of visitedCodes) {
      if (worldMap.byCode.has(code)) count += 1;
    }
    return count;
  }, [visitedCodes, worldMap]);

  const selectedCountries = useMemo(
    () =>
      selectedCountryCodes
        .map((code) => worldMap.byCode.get(code))
        .filter((c): c is ProjectedCountry => Boolean(c)),
    [selectedCountryCodes, worldMap],
  );

  const selectedCountry = selectedCountries[0] ?? null;

  const selectCountry = useCallback(
    (countryCode: string, anchor?: AnchorBounds | null, shouldFocusMap = false) => {
      setSelectedCountryCodes([countryCode]);
      setMultiSelectActive(false);
      setPanelOpen(true);
      if (anchor !== undefined) {
        setAnchorBounds(anchor);
      }
      if (shouldFocusMap) {
        setFocusRequest((prev) => ({
          countryCodes: [countryCode],
          seq: (prev?.seq ?? 0) + 1,
        }));
      }
    },
    [],
  );

  const selectCountriesAndFocus = useCallback(
    (countryCodes: string[]) => {
      const visibleCodes = dedupeCodes(countryCodes).filter((c) => worldMap.byCode.has(c));
      if (visibleCodes.length === 0) return;

      setSelectedCountryCodes([visibleCodes[0]]);
      setMultiSelectActive(false);
      setPanelOpen(true);
      setFocusRequest((prev) => ({
        countryCodes: visibleCodes,
        seq: (prev?.seq ?? 0) + 1,
      }));
    },
    [worldMap],
  );

  const startMultiSelect = useCallback((countryCode: string) => {
    setPanelOpen(false);
    setPanelDirty(false);
    setMultiSelectActive(true);
    setSelectedCountryCodes((prev) =>
      prev.includes(countryCode) ? prev : [...prev, countryCode],
    );
  }, []);

  const toggleCountryInMultiSelect = useCallback((countryCode: string) => {
    setSelectedCountryCodes((prev) => {
      const exists = prev.includes(countryCode);
      const next = exists ? prev.filter((c) => c !== countryCode) : [...prev, countryCode];
      if (next.length === 0) {
        setMultiSelectActive(false);
        setPanelOpen(false);
      } else {
        setMultiSelectActive(true);
      }
      return next;
    });
  }, []);

  const openPanelForSelection = useCallback(() => {
    if (selectedCountryCodes.length === 0) return;
    setPanelOpen(true);
  }, [selectedCountryCodes.length]);

  const clearMultiSelect = useCallback(() => {
    setSelectedCountryCodes([]);
    setMultiSelectActive(false);
    setPanelOpen(false);
    setPanelDirty(false);
    setAnchorBounds(null);
  }, []);

  const updateAnchorBounds = useCallback((anchor: AnchorBounds | null) => {
    setAnchorBounds(anchor);
  }, []);

  const closeCountryPanel = useCallback(() => {
    setPanelOpen(false);
    setPanelDirty(false);
    setMultiSelectActive(false);
    setSelectedCountryCodes([]);
    setAnchorBounds(null);
  }, []);

  const dismissPanelOnMapMove = useCallback(() => {
    if (!panelOpen || panelDirty) return;
    if (preferences.panelMode === 'popover' || preferences.panelMode === 'side-panel') {
      setPanelOpen(false);
      if (!multiSelectActive) {
        setSelectedCountryCodes([]);
      }
      setAnchorBounds(null);
    }
  }, [multiSelectActive, panelDirty, panelOpen, preferences.panelMode]);

  const addTrip = useCallback(
    (input: TripInput): TripRecord => {
      const now = new Date().toISOString();
      const codes = dedupeCodes(input.countryCodes);
      const newTrip: TripRecord = {
        id: generateTripId(),
        countryCodes: codes,
        startDate: input.startDate,
        endDate: input.endDate,
        notes: input.notes.trim(),
        createdAt: now,
        updatedAt: now,
      };
      setTrips((prev) => {
        const next = [newTrip, ...prev];
        persist(next, preferences);
        return next;
      });
      setMultiSelectActive(false);
      if (codes.length > 0) {
        setSelectedCountryCodes([codes[0]]);
      }
      return newTrip;
    },
    [persist, preferences],
  );

  const updateTrip = useCallback(
    (tripId: string, patch: TripInput) => {
      const now = new Date().toISOString();
      const codes = dedupeCodes(patch.countryCodes);
      setTrips((prev) => {
        const next = prev.map((trip) =>
          trip.id === tripId
            ? {
                ...trip,
                countryCodes: codes.length > 0 ? codes : trip.countryCodes,
                startDate: patch.startDate,
                endDate: patch.endDate,
                notes: patch.notes.trim(),
                updatedAt: now,
              }
            : trip,
        );
        persist(next, preferences);
        return next;
      });
    },
    [persist, preferences],
  );

  const deleteTrip = useCallback(
    (tripId: string) => {
      setTrips((prev) => {
        const next = prev.filter((trip) => trip.id !== tripId);
        persist(next, preferences);
        return next;
      });
    },
    [persist, preferences],
  );

  const setPanelMode = useCallback(
    (mode: PanelMode) => {
      setPreferences((prev) => {
        if (prev.panelMode === mode) return prev;
        const next = { ...prev, panelMode: mode };
        persist(trips, next);
        return next;
      });
    },
    [persist, trips],
  );

  const setShowAntarctica = useCallback(
    (show: boolean) => {
      setPreferences((prev) => {
        if (prev.showAntarctica === show) return prev;
        const next = { ...prev, showAntarctica: show };
        persist(trips, next);
        return next;
      });
      if (!show) {
        setSelectedCountryCodes((prev) => {
          const next = prev.filter((c) => c !== 'ATA');
          if (next.length === 0) {
            setPanelOpen(false);
            setMultiSelectActive(false);
            setAnchorBounds(null);
          }
          return next;
        });
      }
    },
    [persist, trips],
  );

  const setAllTripsOpen = useCallback((open: boolean) => {
    setAllTripsOpenState(open);
    if (open) setSettingsOpenState(false);
  }, []);

  const setSettingsOpen = useCallback((open: boolean) => {
    setSettingsOpenState(open);
    if (open) setAllTripsOpenState(false);
  }, []);

  const dismissStorageWarning = useCallback(() => {
    setStorageWarning(null);
  }, []);

  const value = useMemo<AtlasContextValue>(
    () => ({
      worldMap,
      trips,
      tripsByCountry,
      visitedCodes,
      visitedVisibleCount,
      preferences,
      selectedCountryCodes,
      selectedCountries,
      selectedCountry,
      panelOpen,
      multiSelectActive,
      panelDirty,
      anchorBounds,
      allTripsOpen,
      settingsOpen,
      storageWarning,
      focusRequest,
      selectCountry,
      selectCountriesAndFocus,
      toggleCountryInMultiSelect,
      startMultiSelect,
      openPanelForSelection,
      clearMultiSelect,
      updateAnchorBounds,
      setPanelDirty,
      closeCountryPanel,
      dismissPanelOnMapMove,
      addTrip,
      updateTrip,
      deleteTrip,
      setPanelMode,
      setShowAntarctica,
      setAllTripsOpen,
      setSettingsOpen,
      dismissStorageWarning,
    }),
    [
      worldMap,
      trips,
      tripsByCountry,
      visitedCodes,
      visitedVisibleCount,
      preferences,
      selectedCountryCodes,
      selectedCountries,
      selectedCountry,
      panelOpen,
      multiSelectActive,
      panelDirty,
      anchorBounds,
      allTripsOpen,
      settingsOpen,
      storageWarning,
      focusRequest,
      selectCountry,
      selectCountriesAndFocus,
      toggleCountryInMultiSelect,
      startMultiSelect,
      openPanelForSelection,
      clearMultiSelect,
      updateAnchorBounds,
      closeCountryPanel,
      dismissPanelOnMapMove,
      addTrip,
      updateTrip,
      deleteTrip,
      setPanelMode,
      setShowAntarctica,
      setAllTripsOpen,
      setSettingsOpen,
      dismissStorageWarning,
    ],
  );

  return <AtlasContext.Provider value={value}>{children}</AtlasContext.Provider>;
}

export function useAtlas(): AtlasContextValue {
  const ctx = useContext(AtlasContext);
  if (!ctx) {
    throw new Error('useAtlas must be used inside an AtlasProvider');
  }
  return ctx;
}
