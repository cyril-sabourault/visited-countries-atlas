import {
  deleteUser,
  GoogleAuthProvider,
  onAuthStateChanged as firebaseOnAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import type {
  AuthUser,
  SyncedAtlasPreferences,
  SyncStatus,
  TripRecord,
} from '../domain/types';
import { getFirebaseServices, isFirebaseConfigured } from '../firebase/firebaseApp';
import { isMapProjectionMode, sanitizeTripRecord } from './atlasStorage';

export interface CloudUserSnapshot {
  trips: TripRecord[];
  settings: SyncedAtlasPreferences | null;
}

export interface CloudSubscriptionHandlers {
  onTrips: (trips: TripRecord[]) => void;
  onSettings: (settings: SyncedAtlasPreferences) => void;
  onSyncStatus: (status: SyncStatus) => void;
  onError: (message: string) => void;
}

export interface CloudSyncAdapter {
  isAvailable: boolean;
  onAuthStateChanged(callback: (user: AuthUser | null) => void): () => void;
  signInWithGoogle(): Promise<AuthUser>;
  signOut(): Promise<void>;
  fetchUserSnapshot(uid: string): Promise<CloudUserSnapshot>;
  subscribeToUserData(uid: string, handlers: CloudSubscriptionHandlers): () => void;
  upsertTrip(uid: string, trip: TripRecord): Promise<void>;
  deleteTrip(uid: string, tripId: string): Promise<void>;
  replaceAllTrips(
    uid: string,
    nextTrips: TripRecord[],
    existingCloudIds?: string[],
  ): Promise<void>;
  mergeTripsIntoCloud(uid: string, mergedTrips: TripRecord[]): Promise<void>;
  saveSyncedSettings(uid: string, settings: SyncedAtlasPreferences): Promise<void>;
  deleteAccountAndData(uid: string): Promise<void>;
}

const FIRESTORE_BATCH_LIMIT = 450;
const RECENT_LOGIN_THRESHOLD_MS = 4 * 60 * 1000;

function toAuthUser(user: User): AuthUser {
  return {
    uid: user.uid,
    displayName: user.displayName,
    email: user.email,
    photoURL: user.photoURL,
  };
}

export function serializeTripForFirestore(trip: TripRecord): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    id: trip.id,
    countryCodes: [...trip.countryCodes],
    notes: trip.notes,
    createdAt: trip.createdAt,
    updatedAt: trip.updatedAt,
  };

  if (trip.startDate) {
    const start: Record<string, number> = { year: trip.startDate.year };
    if (trip.startDate.month !== undefined) {
      start.month = trip.startDate.month;
      if (trip.startDate.day !== undefined) {
        start.day = trip.startDate.day;
      }
    }
    payload.startDate = start;
  }

  if (trip.endDate && trip.startDate) {
    const end: Record<string, number> = { year: trip.endDate.year };
    if (trip.endDate.month !== undefined) {
      end.month = trip.endDate.month;
      if (trip.endDate.day !== undefined) {
        end.day = trip.endDate.day;
      }
    }
    payload.endDate = end;
  }

  if (trip.stopovers && trip.stopovers.length > 0) {
    payload.stopovers = trip.stopovers.map((s) => ({
      id: s.id,
      name: s.name,
      countryCode: s.countryCode,
      lon: s.lon,
      lat: s.lat,
    }));
  }

  return payload;
}

function sanitizeSyncedSettings(raw: unknown): SyncedAtlasPreferences | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const mapProjection = isMapProjectionMode(obj.mapProjection) ? obj.mapProjection : null;
  const showAntarctica = typeof obj.showAntarctica === 'boolean' ? obj.showAntarctica : null;
  if (mapProjection === null && showAntarctica === null) return null;

  return {
    mapProjection: mapProjection ?? 'flat',
    showAntarctica: showAntarctica ?? false,
  };
}

function formatAuthError(error: unknown): string {
  const code =
    error && typeof error === 'object' && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Sign-in was canceled.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Please allow popups for this site and try again.';
    case 'auth/unauthorized-domain':
      return 'This domain is not authorized for Google Sign-In in Firebase Auth settings.';
    case 'auth/network-request-failed':
      return 'Could not reach Google Sign-In. Check your internet connection and try again.';
    case 'auth/requires-recent-login':
      return 'Please re-confirm your Google sign-in to finish deleting your account.';
    default:
      return error instanceof Error ? error.message : 'Authentication failed. Please try again.';
  }
}

async function commitChunkedOps(
  db: Firestore,
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>,
): Promise<void> {
  for (let i = 0; i < ops.length; i += FIRESTORE_BATCH_LIMIT) {
    const batch = writeBatch(db);
    const slice = ops.slice(i, i + FIRESTORE_BATCH_LIMIT);
    for (const applyOp of slice) {
      applyOp(batch);
    }
    await batch.commit();
  }
}

export function createNoopCloudSyncAdapter(): CloudSyncAdapter {
  const unavailable = () => Promise.reject(new Error('Cloud sync is not configured.'));
  return {
    isAvailable: false,
    onAuthStateChanged: () => () => {},
    signInWithGoogle: unavailable,
    signOut: async () => {},
    fetchUserSnapshot: unavailable,
    subscribeToUserData: () => () => {},
    upsertTrip: unavailable,
    deleteTrip: unavailable,
    replaceAllTrips: unavailable,
    mergeTripsIntoCloud: unavailable,
    saveSyncedSettings: unavailable,
    deleteAccountAndData: unavailable,
  };
}

export function createFirebaseCloudSyncAdapter(): CloudSyncAdapter {
  if (!isFirebaseConfigured()) {
    return createNoopCloudSyncAdapter();
  }

  const getServicesOrThrow = () => {
    const services = getFirebaseServices();
    if (!services) {
      throw new Error('Firebase is not configured.');
    }
    return services;
  };

  const makeGoogleProvider = () => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    return provider;
  };

  return {
    isAvailable: true,

    onAuthStateChanged(callback) {
      const services = getFirebaseServices();
      if (!services) {
        callback(null);
        return () => {};
      }
      return firebaseOnAuthStateChanged(services.auth, (user) => {
        callback(user ? toAuthUser(user) : null);
      });
    },

    async signInWithGoogle() {
      const { auth } = getServicesOrThrow();
      try {
        const result = await signInWithPopup(auth, makeGoogleProvider());
        return toAuthUser(result.user);
      } catch (err) {
        throw new Error(formatAuthError(err));
      }
    },

    async signOut() {
      const { auth } = getServicesOrThrow();
      await firebaseSignOut(auth);
    },

    async fetchUserSnapshot(uid) {
      const { db } = getServicesOrThrow();
      const [userDocSnap, tripsSnap] = await Promise.all([
        getDoc(doc(db, 'users', uid)),
        getDocs(collection(db, 'users', uid, 'trips')),
      ]);

      const settings = userDocSnap.exists()
        ? sanitizeSyncedSettings(userDocSnap.data())
        : null;

      const trips: TripRecord[] = [];
      tripsSnap.forEach((tripDoc) => {
        const sanitized = sanitizeTripRecord({ ...tripDoc.data(), id: tripDoc.id });
        if (sanitized) trips.push(sanitized);
      });

      return { trips, settings };
    },

    subscribeToUserData(uid, handlers) {
      const { db } = getServicesOrThrow();
      let tripsFromCache = false;
      let tripsPendingWrites = false;

      const emitStatus = () => {
        const browserOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
        if (browserOffline || (tripsFromCache && tripsPendingWrites)) {
          handlers.onSyncStatus('offline');
        } else if (tripsPendingWrites) {
          handlers.onSyncStatus('syncing');
        } else {
          handlers.onSyncStatus('synced');
        }
      };

      const onOnline = () => emitStatus();
      const onOffline = () => handlers.onSyncStatus('offline');
      if (typeof window !== 'undefined') {
        window.addEventListener('online', onOnline);
        window.addEventListener('offline', onOffline);
      }

      const unsubTrips = onSnapshot(
        collection(db, 'users', uid, 'trips'),
        { includeMetadataChanges: true },
        (snapshot) => {
          tripsFromCache = snapshot.metadata.fromCache;
          tripsPendingWrites = snapshot.metadata.hasPendingWrites;

          const nextTrips: TripRecord[] = [];
          snapshot.forEach((tripDoc) => {
            const sanitized = sanitizeTripRecord({ ...tripDoc.data(), id: tripDoc.id });
            if (sanitized) nextTrips.push(sanitized);
          });
          handlers.onTrips(nextTrips);
          emitStatus();
        },
        (error) => {
          handlers.onSyncStatus('error');
          handlers.onError(error.message || 'Could not sync trips from Firestore.');
        },
      );

      const unsubSettings = onSnapshot(
        doc(db, 'users', uid),
        (snapshot) => {
          if (!snapshot.exists()) return;
          const settings = sanitizeSyncedSettings(snapshot.data());
          if (settings) {
            handlers.onSettings(settings);
          }
        },
        (error) => {
          handlers.onError(error.message || 'Could not sync settings from Firestore.');
        },
      );

      return () => {
        unsubTrips();
        unsubSettings();
        if (typeof window !== 'undefined') {
          window.removeEventListener('online', onOnline);
          window.removeEventListener('offline', onOffline);
        }
      };
    },

    async upsertTrip(uid, trip) {
      const { db } = getServicesOrThrow();
      await setDoc(doc(db, 'users', uid, 'trips', trip.id), serializeTripForFirestore(trip));
    },

    async deleteTrip(uid, tripId) {
      const { db } = getServicesOrThrow();
      await deleteDoc(doc(db, 'users', uid, 'trips', tripId));
    },

    async replaceAllTrips(uid, nextTrips, existingCloudIds) {
      const { db } = getServicesOrThrow();
      let idsToDelete = existingCloudIds;
      if (!idsToDelete) {
        const snap = await getDocs(collection(db, 'users', uid, 'trips'));
        idsToDelete = snap.docs.map((d) => d.id);
      }

      const nextIds = new Set(nextTrips.map((t) => t.id));
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];

      for (const oldId of idsToDelete) {
        if (!nextIds.has(oldId)) {
          ops.push((batch) => batch.delete(doc(db, 'users', uid, 'trips', oldId)));
        }
      }
      for (const trip of nextTrips) {
        ops.push((batch) =>
          batch.set(doc(db, 'users', uid, 'trips', trip.id), serializeTripForFirestore(trip)),
        );
      }

      await commitChunkedOps(db, ops);
    },

    async mergeTripsIntoCloud(uid, mergedTrips) {
      const { db } = getServicesOrThrow();
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = mergedTrips.map(
        (trip) => (batch) =>
          batch.set(doc(db, 'users', uid, 'trips', trip.id), serializeTripForFirestore(trip)),
      );
      await commitChunkedOps(db, ops);
    },

    async saveSyncedSettings(uid, settings) {
      const { db } = getServicesOrThrow();
      await setDoc(doc(db, 'users', uid), {
        mapProjection: settings.mapProjection,
        showAntarctica: settings.showAntarctica,
        updatedAt: new Date().toISOString(),
      });
    },

    async deleteAccountAndData(uid) {
      const { auth, db } = getServicesOrThrow();
      const currentUser = auth.currentUser;
      if (!currentUser || currentUser.uid !== uid) {
        throw new Error('No matching signed-in account found.');
      }

      // Proactively re-authenticate if the session is older than 4 minutes so we never
      // wipe Firestore documents only for the user to cancel the re-auth popup afterwards.
      const lastSignInMs = currentUser.metadata.lastSignInTime
        ? Date.parse(currentUser.metadata.lastSignInTime)
        : 0;
      if (!lastSignInMs || Date.now() - lastSignInMs > RECENT_LOGIN_THRESHOLD_MS) {
        try {
          await reauthenticateWithPopup(currentUser, makeGoogleProvider());
        } catch (err) {
          throw new Error(formatAuthError(err));
        }
      }

      const tripsSnap = await getDocs(collection(db, 'users', uid, 'trips'));
      const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = tripsSnap.docs.map(
        (d) => (batch) => batch.delete(d.ref),
      );
      ops.push((batch) => batch.delete(doc(db, 'users', uid)));
      await commitChunkedOps(db, ops);

      try {
        await deleteUser(currentUser);
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code ?? '')
            : '';
        if (code === 'auth/requires-recent-login') {
          await reauthenticateWithPopup(currentUser, makeGoogleProvider());
          await deleteUser(currentUser);
          return;
        }
        throw new Error(formatAuthError(err));
      }
    },
  };
}

export const defaultCloudSyncAdapter: CloudSyncAdapter = createFirebaseCloudSyncAdapter();
