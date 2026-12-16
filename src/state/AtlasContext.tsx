import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { compareTripsChronologically } from '../domain/date';
import { getRouteColor } from '../domain/routePalette';
import { classifySignInSync, mergeTrips } from '../domain/tripMerge';
import type {
  AtlasPreferences,
  AtlasStorageV1,
  AuthUser,
  ConflictResolutionStrategy,
  MapProjectionMode,
  PanelMode,
  PendingSyncConflict,
  SyncedAtlasPreferences,
  SyncStatus,
  TripInput,
  TripRecord,
  TripStopover,
} from '../domain/types';
import { getProjectedWorldMap, type ProjectedCountry, type ProjectedWorldMap } from '../map/worldData';
import { defaultAtlasRepository, type AtlasRepository } from '../storage/atlasStorage';
import { defaultCloudSyncAdapter, type CloudSyncAdapter } from '../storage/cloudSync';
import type { AnchorBounds } from '../utils/popoverPosition';
import { isSmallViewportWidth } from '../utils/viewport';

export interface FocusRequest {
  countryCodes: string[];
  seq: number;
}

export interface RenderedRoute {
  id: string;
  color: string;
  stopovers: TripStopover[];
  isDraft?: boolean;
}

export type MapPickMode =
  | {
      type: 'destination';
      selectedCodes: string[];
      onToggle: (code: string) => void;
    }
  | {
      type: 'stopover';
      pendingName: string;
      onPickLocation: (picked: { lon: number; lat: number; countryCode: string }) => void;
    };

export interface DraftRoutePreview {
  editingTripId: string | null;
  stopovers: TripStopover[];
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
  mobilePanelHeight: number;
  allTripsOpen: boolean;
  settingsOpen: boolean;
  storageWarning: string | null;
  focusRequest: FocusRequest | null;
  popoverDismissRequest: number;
  mapPickMode: MapPickMode | null;
  activeRoutes: RenderedRoute[];
  routeColorByTripId: Map<string, string>;
  // Auth & Cloud Sync (Phase 2)
  authAvailable: boolean;
  authLoading: boolean;
  user: AuthUser | null;
  syncStatus: SyncStatus;
  authError: string | null;
  pendingConflict: PendingSyncConflict | null;
  signInWithGoogle: () => Promise<void>;
  resolveSyncConflict: (strategy: ConflictResolutionStrategy) => Promise<void>;
  cancelSyncConflict: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<boolean>;
  dismissAuthError: () => void;
  // Map & Trip Actions
  selectCountry: (countryCode: string, anchor?: AnchorBounds | null, shouldFocusMap?: boolean) => void;
  selectCountriesAndFocus: (countryCodes: string[]) => void;
  toggleCountryInMultiSelect: (countryCode: string) => void;
  startMultiSelect: (countryCode: string) => void;
  openPanelForSelection: () => void;
  clearMultiSelect: () => void;
  updateAnchorBounds: (anchor: AnchorBounds | null) => void;
  setMobilePanelHeight: (height: number) => void;
  setPanelDirty: (dirty: boolean) => void;
  setMapPickMode: (mode: MapPickMode | null) => void;
  setDraftRoutePreview: (draft: DraftRoutePreview | null) => void;
  closeCountryPanel: () => void;
  requestDismissPopover: () => void;
  addTrip: (input: TripInput) => TripRecord;
  updateTrip: (tripId: string, patch: TripInput) => void;
  deleteTrip: (tripId: string) => void;
  replaceAllTrips: (nextTrips: TripRecord[]) => void;
  setPanelMode: (mode: PanelMode) => void;
  setPanelCollapsed: (collapsed: boolean) => void;
  setShowAntarctica: (show: boolean) => void;
  setMapProjection: (mode: MapProjectionMode) => void;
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
  cloudSync?: CloudSyncAdapter;
  children: ReactNode;
}

export function AtlasProvider({
  repository = defaultAtlasRepository,
  cloudSync = defaultCloudSyncAdapter,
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

  // Auth & Cloud Sync state
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('local');
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingConflict, setPendingConflict] = useState<PendingSyncConflict | null>(null);

  const [selectedCountryCodes, setSelectedCountryCodes] = useState<string[]>([]);
  const [panelOpen, setPanelOpen] = useState(false);
  const [multiSelectActive, setMultiSelectActive] = useState(false);
  const [panelDirty, setPanelDirty] = useState(false);
  const [anchorBounds, setAnchorBounds] = useState<AnchorBounds | null>(null);
  const [mobilePanelHeight, setMobilePanelHeight] = useState(0);
  const [allTripsOpen, setAllTripsOpenState] = useState(false);
  const [settingsOpen, setSettingsOpenState] = useState(false);
  const [focusRequest, setFocusRequest] = useState<FocusRequest | null>(null);
  const [popoverDismissRequest, setPopoverDismissRequest] = useState(0);
  const [mapPickMode, setMapPickMode] = useState<MapPickMode | null>(null);
  const [draftRoutePreview, setDraftRoutePreview] = useState<DraftRoutePreview | null>(null);

  // Live refs for safe async reconciliation without tearing down listeners on every edit
  const tripsRef = useRef<TripRecord[]>(trips);
  tripsRef.current = trips;
  const preferencesRef = useRef<AtlasPreferences>(preferences);
  preferencesRef.current = preferences;

  const activeCloudUidRef = useRef<string | null>(null);
  const wasSignedInRef = useRef(false);
  const suppressClearOnSignOutRef = useRef(false);
  const unsubCloudRef = useRef<(() => void) | null>(null);
  const authSeqRef = useRef(0);

  const persistLocal = useCallback(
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

  const clearLocalTripsPreservingPrefs = useCallback(
    (prefs: AtlasPreferences) => {
      persistLocal([], prefs);
    },
    [persistLocal],
  );

  const resetPanelSelection = useCallback(() => {
    setSelectedCountryCodes([]);
    setPanelOpen(false);
    setPanelDirty(false);
    setMultiSelectActive(false);
    setMapPickMode(null);
    setDraftRoutePreview(null);
    setAnchorBounds(null);
  }, []);

  const applySyncedSettings = useCallback(
    (remoteSettings: SyncedAtlasPreferences) => {
      const nextPrefs: AtlasPreferences = {
        ...preferencesRef.current,
        mapProjection: remoteSettings.mapProjection,
        showAntarctica: remoteSettings.showAntarctica,
      };
      preferencesRef.current = nextPrefs;
      setPreferences(nextPrefs);
      if (remoteSettings.mapProjection === 'flat' && !remoteSettings.showAntarctica) {
        setSelectedCountryCodes((prev) => {
          const filtered = prev.filter((c) => c !== 'ATA');
          if (prev.length > 0 && filtered.length === 0) {
            setPanelOpen(false);
            setMultiSelectActive(false);
            setMapPickMode(null);
            setDraftRoutePreview(null);
            setAnchorBounds(null);
          }
          return filtered;
        });
      }
      return nextPrefs;
    },
    [],
  );

  const attachCloudSubscription = useCallback(
    (uid: string) => {
      unsubCloudRef.current?.();
      activeCloudUidRef.current = uid;

      unsubCloudRef.current = cloudSync.subscribeToUserData(uid, {
        onTrips: (remoteTrips) => {
          tripsRef.current = remoteTrips;
          setTrips(remoteTrips);
        },
        onSettings: (remoteSettings) => {
          applySyncedSettings(remoteSettings);
        },
        onSyncStatus: (status) => {
          setSyncStatus(status);
        },
        onError: (message) => {
          setAuthError(message);
        },
      });
    },
    [applySyncedSettings, cloudSync],
  );

  useEffect(() => {
    if (!cloudSync.isAvailable) return;

    const unsubAuth = cloudSync.onAuthStateChanged((nextUser) => {
      const seq = ++authSeqRef.current;

      if (!nextUser) {
        unsubCloudRef.current?.();
        unsubCloudRef.current = null;
        activeCloudUidRef.current = null;

        const shouldClear = wasSignedInRef.current && !suppressClearOnSignOutRef.current;
        suppressClearOnSignOutRef.current = false;
        wasSignedInRef.current = false;

        setUser(null);
        setPendingConflict(null);
        setSyncStatus('local');
        setAuthLoading(false);

        if (shouldClear) {
          tripsRef.current = [];
          setTrips([]);
          clearLocalTripsPreservingPrefs(preferencesRef.current);
          resetPanelSelection();
        }
        return;
      }

      // Already synced to this exact account
      if (activeCloudUidRef.current === nextUser.uid) {
        setUser(nextUser);
        return;
      }

      wasSignedInRef.current = true;
      setUser(nextUser);
      setAuthLoading(true);
      setSyncStatus('syncing');
      setAuthError(null);

      void (async () => {
        try {
          const snapshot = await cloudSync.fetchUserSnapshot(nextUser.uid);
          if (seq !== authSeqRef.current) return;

          const localTrips = tripsRef.current;
          const localPrefs = preferencesRef.current;
          const classification = classifySignInSync(localTrips, snapshot.trips);

          if (classification === 'conflict') {
            setPendingConflict({
              user: nextUser,
              localTrips,
              cloudTrips: snapshot.trips,
              cloudSettings: snapshot.settings,
            });
            setAuthLoading(false);
            return;
          }

          if (classification === 'upload-local') {
            await cloudSync.mergeTripsIntoCloud(nextUser.uid, localTrips);
            if (seq !== authSeqRef.current) return;

            const syncedPrefs: SyncedAtlasPreferences = {
              mapProjection: localPrefs.mapProjection,
              showAntarctica: localPrefs.showAntarctica,
            };
            await cloudSync.saveSyncedSettings(nextUser.uid, syncedPrefs);
            if (seq !== authSeqRef.current) return;

            clearLocalTripsPreservingPrefs(localPrefs);
            setSyncStatus('synced');
            attachCloudSubscription(nextUser.uid);
            setAuthLoading(false);
            return;
          }

          // 'load-cloud' or 'in-sync'
          let appliedPrefs = localPrefs;
          if (snapshot.settings) {
            appliedPrefs = applySyncedSettings(snapshot.settings);
          } else {
            await cloudSync.saveSyncedSettings(nextUser.uid, {
              mapProjection: localPrefs.mapProjection,
              showAntarctica: localPrefs.showAntarctica,
            });
            if (seq !== authSeqRef.current) return;
          }

          tripsRef.current = snapshot.trips;
          setTrips(snapshot.trips);
          clearLocalTripsPreservingPrefs(appliedPrefs);
          setSyncStatus('synced');
          attachCloudSubscription(nextUser.uid);
          setAuthLoading(false);
        } catch (err) {
          if (seq !== authSeqRef.current) return;
          setSyncStatus('error');
          setAuthError(
            err instanceof Error ? err.message : 'Could not sync your trips from the cloud.',
          );
          setAuthLoading(false);
        }
      })();
    });

    return () => {
      unsubAuth();
      unsubCloudRef.current?.();
      unsubCloudRef.current = null;
    };
  }, [
    applySyncedSettings,
    attachCloudSubscription,
    clearLocalTripsPreservingPrefs,
    cloudSync,
    resetPanelSelection,
  ]);

  const signInWithGoogle = useCallback(async () => {
    if (!cloudSync.isAvailable) return;
    setAuthError(null);
    setAuthLoading(true);
    try {
      await cloudSync.signInWithGoogle();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not sign in with Google.');
      setAuthLoading(false);
    }
  }, [cloudSync]);

  const resolveSyncConflict = useCallback(
    async (strategy: ConflictResolutionStrategy) => {
      if (!pendingConflict) return;
      const { user: conflictUser, localTrips, cloudTrips, cloudSettings } = pendingConflict;
      setAuthLoading(true);
      setAuthError(null);

      try {
        const localPrefs = preferencesRef.current;
        let finalTrips: TripRecord[];
        let finalPrefs = localPrefs;

        if (strategy === 'merge') {
          finalTrips = mergeTrips(localTrips, cloudTrips);
          await cloudSync.mergeTripsIntoCloud(conflictUser.uid, finalTrips);
          if (cloudSettings) {
            finalPrefs = applySyncedSettings(cloudSettings);
          } else {
            await cloudSync.saveSyncedSettings(conflictUser.uid, {
              mapProjection: localPrefs.mapProjection,
              showAntarctica: localPrefs.showAntarctica,
            });
          }
        } else if (strategy === 'keep-cloud') {
          finalTrips = cloudTrips;
          if (cloudSettings) {
            finalPrefs = applySyncedSettings(cloudSettings);
          }
        } else {
          // 'replace-cloud'
          finalTrips = localTrips;
          await cloudSync.replaceAllTrips(
            conflictUser.uid,
            localTrips,
            cloudTrips.map((t) => t.id),
          );
          await cloudSync.saveSyncedSettings(conflictUser.uid, {
            mapProjection: localPrefs.mapProjection,
            showAntarctica: localPrefs.showAntarctica,
          });
        }

        tripsRef.current = finalTrips;
        setTrips(finalTrips);
        clearLocalTripsPreservingPrefs(finalPrefs);
        setPendingConflict(null);
        setSyncStatus('synced');
        attachCloudSubscription(conflictUser.uid);
      } catch (err) {
        setSyncStatus('error');
        setAuthError(
          err instanceof Error ? err.message : 'Could not complete conflict resolution.',
        );
      } finally {
        setAuthLoading(false);
      }
    },
    [
      applySyncedSettings,
      attachCloudSubscription,
      clearLocalTripsPreservingPrefs,
      cloudSync,
      pendingConflict,
    ],
  );

  const cancelSyncConflict = useCallback(async () => {
    // Preserve untouched local trips on this device while cleanly cancelling sign-in
    suppressClearOnSignOutRef.current = true;
    setPendingConflict(null);
    setAuthError(null);
    try {
      await cloudSync.signOut();
    } catch {
      suppressClearOnSignOutRef.current = false;
    }
  }, [cloudSync]);

  const signOut = useCallback(async () => {
    setAuthError(null);
    unsubCloudRef.current?.();
    unsubCloudRef.current = null;
    activeCloudUidRef.current = null;

    try {
      await cloudSync.signOut();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not sign out.');
      return;
    }

    wasSignedInRef.current = false;
    tripsRef.current = [];
    setTrips([]);
    setUser(null);
    setPendingConflict(null);
    setSyncStatus('local');
    clearLocalTripsPreservingPrefs(preferencesRef.current);
    resetPanelSelection();
  }, [clearLocalTripsPreservingPrefs, cloudSync, resetPanelSelection]);

  const deleteAccount = useCallback(async (): Promise<boolean> => {
    const currentUser = user;
    if (!currentUser) return false;

    setAuthError(null);
    setAuthLoading(true);

    // Pause live listener during wipe so intermediate deletes don't flicker UI
    unsubCloudRef.current?.();
    unsubCloudRef.current = null;
    activeCloudUidRef.current = null;

    try {
      await cloudSync.deleteAccountAndData(currentUser.uid);

      wasSignedInRef.current = false;
      tripsRef.current = [];
      setTrips([]);
      setUser(null);
      setPendingConflict(null);
      setSyncStatus('local');
      clearLocalTripsPreservingPrefs(preferencesRef.current);
      resetPanelSelection();
      return true;
    } catch (err) {
      // User canceled re-auth or network failed — restore live sync cleanly
      setAuthError(
        err instanceof Error ? err.message : 'Could not delete your account. Please try again.',
      );
      attachCloudSubscription(currentUser.uid);
      return false;
    } finally {
      setAuthLoading(false);
    }
  }, [attachCloudSubscription, clearLocalTripsPreservingPrefs, cloudSync, resetPanelSelection, user]);

  const dismissAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const includeAntarctica =
    preferences.mapProjection === 'globe' || preferences.showAntarctica;

  const worldMap = useMemo(
    () => getProjectedWorldMap(includeAntarctica),
    [includeAntarctica],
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

  const { activeRoutes, routeColorByTripId } = useMemo(() => {
    const colorMap = new Map<string, string>();
    const routes: RenderedRoute[] = [];

    if (selectedCountryCodes.length === 0 && !draftRoutePreview) {
      return { activeRoutes: routes, routeColorByTripId: colorMap };
    }

    const selectedSet = new Set(selectedCountryCodes);

    const matchingTrips = trips
      .filter((trip) => {
        const stops = trip.stopovers;
        if (!stops || stops.length === 0) return false;
        const touchesCountry = trip.countryCodes.some((c) => selectedSet.has(c));
        const touchesStopover = stops.some((s) => selectedSet.has(s.countryCode));
        return touchesCountry || touchesStopover;
      })
      .sort((a, b) => compareTripsChronologically(a, b, 'asc'));

    matchingTrips.forEach((trip, idx) => {
      const color = getRouteColor(idx);
      colorMap.set(trip.id, color);

      if (draftRoutePreview && draftRoutePreview.editingTripId === trip.id) {
        if (draftRoutePreview.stopovers.length > 0) {
          routes.push({
            id: trip.id,
            color,
            stopovers: draftRoutePreview.stopovers,
            isDraft: true,
          });
        }
      } else {
        routes.push({
          id: trip.id,
          color,
          stopovers: trip.stopovers!,
        });
      }
    });

    if (
      draftRoutePreview &&
      draftRoutePreview.editingTripId === null &&
      draftRoutePreview.stopovers.length > 0
    ) {
      routes.push({
        id: 'draft-route',
        color: getRouteColor(matchingTrips.length),
        stopovers: draftRoutePreview.stopovers,
        isDraft: true,
      });
    }

    return { activeRoutes: routes, routeColorByTripId: colorMap };
  }, [draftRoutePreview, selectedCountryCodes, trips]);

  const selectCountry = useCallback(
    (countryCode: string, anchor?: AnchorBounds | null, shouldFocusMap = false) => {
      if (isSmallViewportWidth()) {
        setAllTripsOpenState(false);
      }
      setSelectedCountryCodes([countryCode]);
      setMultiSelectActive(false);
      setMapPickMode(null);
      setDraftRoutePreview(null);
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

      if (isSmallViewportWidth()) {
        setAllTripsOpenState(false);
      }
      setSelectedCountryCodes([visibleCodes[0]]);
      setMultiSelectActive(false);
      setMapPickMode(null);
      setDraftRoutePreview(null);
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
    setMapPickMode(null);
    setDraftRoutePreview(null);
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
    if (isSmallViewportWidth()) {
      setAllTripsOpenState(false);
    }
    setPanelOpen(true);
  }, [selectedCountryCodes.length]);

  const clearMultiSelect = useCallback(() => {
    resetPanelSelection();
  }, [resetPanelSelection]);

  const updateAnchorBounds = useCallback((anchor: AnchorBounds | null) => {
    setAnchorBounds(anchor);
  }, []);

  const closeCountryPanel = useCallback(() => {
    resetPanelSelection();
  }, [resetPanelSelection]);

  const requestDismissPopover = useCallback(() => {
    if (!panelOpen || preferences.panelMode !== 'popover' || mapPickMode !== null) return;
    setPopoverDismissRequest((n) => n + 1);
  }, [mapPickMode, panelOpen, preferences.panelMode]);

  const addTrip = useCallback(
    (input: TripInput): TripRecord => {
      const now = new Date().toISOString();
      const codes = dedupeCodes(input.countryCodes);
      const stopovers = input.stopovers && input.stopovers.length > 0 ? input.stopovers : undefined;
      const newTrip: TripRecord = {
        id: generateTripId(),
        countryCodes: codes,
        startDate: input.startDate,
        endDate: input.endDate,
        notes: input.notes.trim(),
        ...(stopovers ? { stopovers } : {}),
        createdAt: now,
        updatedAt: now,
      };
      const nextTrips = [newTrip, ...tripsRef.current];
      tripsRef.current = nextTrips;
      setTrips(nextTrips);

      const cloudUid = activeCloudUidRef.current;
      if (cloudUid) {
        void cloudSync.upsertTrip(cloudUid, newTrip).catch((err) => {
          setSyncStatus('error');
          setAuthError(err instanceof Error ? err.message : 'Could not save trip to cloud.');
        });
      } else {
        persistLocal(nextTrips, preferencesRef.current);
      }

      setMultiSelectActive(false);
      setMapPickMode(null);
      setDraftRoutePreview(null);
      if (codes.length > 0) {
        setSelectedCountryCodes([codes[0]]);
      }
      return newTrip;
    },
    [cloudSync, persistLocal],
  );

  const updateTrip = useCallback(
    (tripId: string, patch: TripInput) => {
      const now = new Date().toISOString();
      const codes = dedupeCodes(patch.countryCodes);
      const stopovers = patch.stopovers && patch.stopovers.length > 0 ? patch.stopovers : undefined;

      let updatedRecord: TripRecord | null = null;
      const nextTrips = tripsRef.current.map((trip) => {
        if (trip.id !== tripId) return trip;
        updatedRecord = {
          ...trip,
          countryCodes: codes.length > 0 ? codes : trip.countryCodes,
          startDate: patch.startDate,
          endDate: patch.endDate,
          notes: patch.notes.trim(),
          ...(stopovers ? { stopovers } : { stopovers: undefined }),
          updatedAt: now,
        };
        return updatedRecord;
      });

      tripsRef.current = nextTrips;
      setTrips(nextTrips);

      const cloudUid = activeCloudUidRef.current;
      if (cloudUid && updatedRecord) {
        void cloudSync.upsertTrip(cloudUid, updatedRecord).catch((err) => {
          setSyncStatus('error');
          setAuthError(err instanceof Error ? err.message : 'Could not update trip in cloud.');
        });
      } else {
        persistLocal(nextTrips, preferencesRef.current);
      }

      setMapPickMode(null);
      setDraftRoutePreview(null);
    },
    [cloudSync, persistLocal],
  );

  const deleteTrip = useCallback(
    (tripId: string) => {
      const nextTrips = tripsRef.current.filter((trip) => trip.id !== tripId);
      tripsRef.current = nextTrips;
      setTrips(nextTrips);

      const cloudUid = activeCloudUidRef.current;
      if (cloudUid) {
        void cloudSync.deleteTrip(cloudUid, tripId).catch((err) => {
          setSyncStatus('error');
          setAuthError(err instanceof Error ? err.message : 'Could not delete trip from cloud.');
        });
      } else {
        persistLocal(nextTrips, preferencesRef.current);
      }
    },
    [cloudSync, persistLocal],
  );

  const replaceAllTrips = useCallback(
    (nextTrips: TripRecord[]) => {
      const previousIds = tripsRef.current.map((t) => t.id);
      tripsRef.current = nextTrips;
      setTrips(nextTrips);

      const cloudUid = activeCloudUidRef.current;
      if (cloudUid) {
        void cloudSync.replaceAllTrips(cloudUid, nextTrips, previousIds).catch((err) => {
          setSyncStatus('error');
          setAuthError(err instanceof Error ? err.message : 'Could not update trips in cloud.');
        });
      } else {
        persistLocal(nextTrips, preferencesRef.current);
      }

      resetPanelSelection();
    },
    [cloudSync, persistLocal, resetPanelSelection],
  );

  const setPanelMode = useCallback(
    (mode: PanelMode) => {
      if (preferencesRef.current.panelMode === mode) return;
      const nextPrefs: AtlasPreferences = { ...preferencesRef.current, panelMode: mode };
      preferencesRef.current = nextPrefs;
      setPreferences(nextPrefs);

      // Per-device preference: always stored locally; keep local trips empty when cloud-synced
      const cloudUid = activeCloudUidRef.current;
      persistLocal(cloudUid ? [] : tripsRef.current, nextPrefs);
    },
    [persistLocal],
  );

  const setPanelCollapsed = useCallback(
    (collapsed: boolean) => {
      if (Boolean(preferencesRef.current.panelCollapsed) === collapsed) return;
      const nextPrefs: AtlasPreferences = {
        ...preferencesRef.current,
        panelCollapsed: collapsed,
      };
      preferencesRef.current = nextPrefs;
      setPreferences(nextPrefs);

      // Per-device preference: always stored locally; keep local trips empty when cloud-synced
      const cloudUid = activeCloudUidRef.current;
      persistLocal(cloudUid ? [] : tripsRef.current, nextPrefs);
    },
    [persistLocal],
  );

  const setShowAntarctica = useCallback(
    (show: boolean) => {
      if (preferencesRef.current.showAntarctica === show) return;
      const nextPrefs: AtlasPreferences = { ...preferencesRef.current, showAntarctica: show };
      preferencesRef.current = nextPrefs;
      setPreferences(nextPrefs);

      const cloudUid = activeCloudUidRef.current;
      if (cloudUid) {
        void cloudSync
          .saveSyncedSettings(cloudUid, {
            mapProjection: nextPrefs.mapProjection,
            showAntarctica: nextPrefs.showAntarctica,
          })
          .catch((err) => {
            setAuthError(
              err instanceof Error ? err.message : 'Could not sync map display settings.',
            );
          });
      } else {
        persistLocal(tripsRef.current, nextPrefs);
      }

      if (nextPrefs.mapProjection === 'flat' && !show) {
        setSelectedCountryCodes((prev) => {
          const next = prev.filter((c) => c !== 'ATA');
          if (next.length === 0) {
            setPanelOpen(false);
            setMultiSelectActive(false);
            setMapPickMode(null);
            setDraftRoutePreview(null);
            setAnchorBounds(null);
          }
          return next;
        });
      }
    },
    [cloudSync, persistLocal],
  );

  const setMapProjection = useCallback(
    (mode: MapProjectionMode) => {
      if (preferencesRef.current.mapProjection === mode) return;
      const nextPrefs: AtlasPreferences = { ...preferencesRef.current, mapProjection: mode };
      preferencesRef.current = nextPrefs;
      setPreferences(nextPrefs);

      const cloudUid = activeCloudUidRef.current;
      if (cloudUid) {
        void cloudSync
          .saveSyncedSettings(cloudUid, {
            mapProjection: nextPrefs.mapProjection,
            showAntarctica: nextPrefs.showAntarctica,
          })
          .catch((err) => {
            setAuthError(
              err instanceof Error ? err.message : 'Could not sync map display settings.',
            );
          });
      } else {
        persistLocal(tripsRef.current, nextPrefs);
      }

      if (mode === 'flat' && !nextPrefs.showAntarctica) {
        setSelectedCountryCodes((prev) => {
          const next = prev.filter((c) => c !== 'ATA');
          if (prev.length > 0 && next.length === 0) {
            setPanelOpen(false);
            setMultiSelectActive(false);
            setMapPickMode(null);
            setDraftRoutePreview(null);
            setAnchorBounds(null);
          }
          return next;
        });
      }
    },
    [cloudSync, persistLocal],
  );

  const setAllTripsOpen = useCallback(
    (open: boolean) => {
      setAllTripsOpenState(open);
      if (open) {
        setSettingsOpenState(false);
        if (isSmallViewportWidth()) {
          resetPanelSelection();
        }
      }
    },
    [resetPanelSelection],
  );

  const setSettingsOpen = useCallback((open: boolean) => {
    setSettingsOpenState(open);
    // On small-width devices, Settings opens on top of whatever panel is already open
    if (open && !isSmallViewportWidth()) {
      setAllTripsOpenState(false);
    }
  }, []);

  // If viewport shrinks to small width while both Country Panel and All Trips are open, keep only Country Panel
  useEffect(() => {
    if (!panelOpen || !allTripsOpen) return;
    const enforceSmallExclusivity = () => {
      if (isSmallViewportWidth()) {
        setAllTripsOpenState(false);
      }
    };
    enforceSmallExclusivity();
    window.addEventListener('resize', enforceSmallExclusivity);
    return () => window.removeEventListener('resize', enforceSmallExclusivity);
  }, [allTripsOpen, panelOpen]);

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
      mobilePanelHeight,
      allTripsOpen,
      settingsOpen,
      storageWarning,
      focusRequest,
      popoverDismissRequest,
      mapPickMode,
      activeRoutes,
      routeColorByTripId,
      authAvailable: cloudSync.isAvailable,
      authLoading,
      user,
      syncStatus,
      authError,
      pendingConflict,
      signInWithGoogle,
      resolveSyncConflict,
      cancelSyncConflict,
      signOut,
      deleteAccount,
      dismissAuthError,
      selectCountry,
      selectCountriesAndFocus,
      toggleCountryInMultiSelect,
      startMultiSelect,
      openPanelForSelection,
      clearMultiSelect,
      updateAnchorBounds,
      setMobilePanelHeight,
      setPanelDirty,
      setMapPickMode,
      setDraftRoutePreview,
      closeCountryPanel,
      requestDismissPopover,
      addTrip,
      updateTrip,
      deleteTrip,
      replaceAllTrips,
      setPanelMode,
      setPanelCollapsed,
      setShowAntarctica,
      setMapProjection,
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
      mobilePanelHeight,
      allTripsOpen,
      settingsOpen,
      storageWarning,
      focusRequest,
      popoverDismissRequest,
      mapPickMode,
      activeRoutes,
      routeColorByTripId,
      cloudSync.isAvailable,
      authLoading,
      user,
      syncStatus,
      authError,
      pendingConflict,
      signInWithGoogle,
      resolveSyncConflict,
      cancelSyncConflict,
      signOut,
      deleteAccount,
      dismissAuthError,
      selectCountry,
      selectCountriesAndFocus,
      toggleCountryInMultiSelect,
      startMultiSelect,
      openPanelForSelection,
      clearMultiSelect,
      updateAnchorBounds,
      closeCountryPanel,
      requestDismissPopover,
      addTrip,
      updateTrip,
      deleteTrip,
      replaceAllTrips,
      setPanelMode,
      setPanelCollapsed,
      setShowAntarctica,
      setMapProjection,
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
