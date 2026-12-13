import { type FirebaseApp, getApps, initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, type Auth } from "firebase/auth";
import {
  connectFirestoreEmulator,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  type Firestore,
} from "firebase/firestore";

/**
 * Project id used with the Firebase Local Emulator Suite (firebase.json).
 * `demo-` projects can never reach real Firebase resources.
 */
export const EMULATOR_PROJECT_ID = "demo-built-daily";

/** Hosts match the `emulators` block in firebase.json. */
const AUTH_EMULATOR_URL = "http://127.0.0.1:9099";
const FIRESTORE_EMULATOR_HOST = "127.0.0.1";
const FIRESTORE_EMULATOR_PORT = 8080;

/**
 * True when the app should talk to the local Auth + Firestore emulators
 * instead of the real project (`npm run dev:emulators`, `npm run e2e:emulators`).
 * Inlined at build time; leave it unset everywhere else, including Vercel.
 */
export function emulatorsEnabled(): boolean {
  return process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";
}

/**
 * The emulators accept any API key, so emulator mode uses placeholder values
 * throughout: nothing in it can point at the real project, even when
 * `.env.local` holds real NEXT_PUBLIC_FIREBASE_* values.
 */
const firebaseConfig = emulatorsEnabled()
  ? {
      apiKey: "demo-api-key",
      authDomain: `${EMULATOR_PROJECT_ID}.firebaseapp.com`,
      projectId: EMULATOR_PROJECT_ID,
      storageBucket: undefined,
      messagingSenderId: undefined,
      appId: "demo-app-id",
    }
  : {
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    };

/** True when public Firebase env vars are present (safe on server + client). */
export function isFirebaseConfigured(): boolean {
  return Boolean(
    firebaseConfig.apiKey &&
    firebaseConfig.authDomain &&
    firebaseConfig.projectId &&
    firebaseConfig.appId,
  );
}

function hasBrowserConfig(): boolean {
  return typeof window !== "undefined" && isFirebaseConfigured();
}

let app: FirebaseApp | null = null;

/**
 * Lazily initializes the Firebase web app on the client when env vars are set.
 */
export function getFirebaseApp(): FirebaseApp | null {
  if (!hasBrowserConfig()) return null;
  if (!app) {
    const existing = getApps()[0];
    app = existing ?? initializeApp(firebaseConfig);
    // Connect only a freshly created app: after a hot reload the existing
    // Auth instance is already connected and must not be connected twice.
    if (!existing && emulatorsEnabled()) {
      connectAuthEmulator(getAuth(app), AUTH_EMULATOR_URL, {
        disableWarnings: true,
      });
    }
  }
  return app;
}

export function getFirebaseAuth(): Auth | null {
  const a = getFirebaseApp();
  return a ? getAuth(a) : null;
}

let db: Firestore | null = null;

/**
 * Firestore with its offline cache kept in IndexedDB, so data you've loaded is
 * there with no signal (the gym basement) and writes made offline are queued and
 * survive closing the app. Browsers without IndexedDB (some private windows) fall
 * back to the in-memory cache on their own.
 */
export function getFirestoreDb(): Firestore | null {
  const a = getFirebaseApp();
  if (!a) return null;
  if (!db) {
    try {
      db = initializeFirestore(a, {
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      });
      if (emulatorsEnabled()) {
        connectFirestoreEmulator(
          db,
          FIRESTORE_EMULATOR_HOST,
          FIRESTORE_EMULATOR_PORT,
        );
      }
    } catch {
      // Already initialized (e.g. after a hot reload): use that instance,
      // which is already connected to the emulator when emulators are on.
      db = getFirestore(a);
    }
  }
  return db;
}
