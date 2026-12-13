import { getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore';

export interface FirebaseEnvConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  databaseId: string;
}

export function readFirebaseEnvConfig(): FirebaseEnvConfig | null {
  const apiKey = (import.meta.env.VITE_FIREBASE_API_KEY ?? '').trim();
  const authDomain = (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim();
  const projectId = (import.meta.env.VITE_FIREBASE_PROJECT_ID ?? '').trim();
  const appId = (import.meta.env.VITE_FIREBASE_APP_ID ?? '').trim();
  const databaseId = (import.meta.env.VITE_FIREBASE_DATABASE_ID ?? 'atlas').trim() || 'atlas';

  if (!apiKey || !authDomain || !projectId || !appId) {
    return null;
  }

  return {
    apiKey,
    authDomain,
    projectId,
    appId,
    databaseId,
  };
}

export function isFirebaseConfigured(): boolean {
  return readFirebaseEnvConfig() !== null;
}

interface FirebaseServices {
  app: FirebaseApp;
  auth: Auth;
  db: Firestore;
  databaseId: string;
}

let cachedServices: FirebaseServices | null = null;

export function getFirebaseServices(): FirebaseServices | null {
  if (cachedServices) return cachedServices;

  const config = readFirebaseEnvConfig();
  if (!config) return null;

  const existingApps = getApps();
  const app =
    existingApps.length > 0
      ? existingApps[0]
      : initializeApp({
          apiKey: config.apiKey,
          authDomain: config.authDomain,
          projectId: config.projectId,
          appId: config.appId,
        });

  const auth = getAuth(app);

  let db: Firestore;
  try {
    db = initializeFirestore(
      app,
      {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      config.databaseId,
    );
  } catch {
    try {
      db = initializeFirestore(
        app,
        {
          localCache: memoryLocalCache(),
        },
        config.databaseId,
      );
    } catch {
      db = getFirestore(app, config.databaseId);
    }
  }

  cachedServices = { app, auth, db, databaseId: config.databaseId };
  return cachedServices;
}
