import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { initializeApp, connectAuthEmulator, connectFirestoreEmulator } =
  vi.hoisted(() => ({
    initializeApp: vi.fn((config: object) => ({ config })),
    connectAuthEmulator: vi.fn(),
    connectFirestoreEmulator: vi.fn(),
  }));

vi.mock("firebase/app", () => ({
  getApps: () => [],
  initializeApp,
}));
vi.mock("firebase/auth", () => ({
  getAuth: () => ({ kind: "auth" }),
  connectAuthEmulator,
}));
vi.mock("firebase/firestore", () => ({
  connectFirestoreEmulator,
  getFirestore: vi.fn(),
  initializeFirestore: () => ({ kind: "firestore" }),
  persistentLocalCache: vi.fn(),
  persistentMultipleTabManager: vi.fn(),
}));

const REAL_ENV = {
  NEXT_PUBLIC_FIREBASE_API_KEY: "real-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "real.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "real-project",
  NEXT_PUBLIC_FIREBASE_APP_ID: "real-app",
};

/** lib/firebase reads env at import time, so import it fresh per test. */
async function loadFirebase(env: Record<string, string>) {
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value);
  vi.resetModules();
  return import("./firebase");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("NEXT_PUBLIC_USE_FIREBASE_EMULATORS", "");
  for (const key of Object.keys(REAL_ENV)) vi.stubEnv(key, "");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("lib/firebase without the emulator flag", () => {
  it("stays unconfigured when no Firebase env vars are set", async () => {
    const firebase = await loadFirebase({});
    expect(firebase.isFirebaseConfigured()).toBe(false);
    expect(firebase.getFirebaseApp()).toBeNull();
  });

  it("uses the real project and never connects to emulators", async () => {
    const firebase = await loadFirebase(REAL_ENV);
    firebase.getFirebaseApp();
    firebase.getFirestoreDb();
    expect(initializeApp).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "real-project" }),
    );
    expect(connectAuthEmulator).not.toHaveBeenCalled();
    expect(connectFirestoreEmulator).not.toHaveBeenCalled();
  });
});

describe("lib/firebase with NEXT_PUBLIC_USE_FIREBASE_EMULATORS=true", () => {
  it("uses the demo project, even when real env vars are set", async () => {
    const firebase = await loadFirebase({
      ...REAL_ENV,
      NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true",
    });
    expect(firebase.isFirebaseConfigured()).toBe(true);
    firebase.getFirebaseApp();
    expect(initializeApp).toHaveBeenCalledWith(
      expect.objectContaining({
        apiKey: "demo-api-key",
        projectId: "demo-built-daily",
      }),
    );
  });

  it("connects Auth and Firestore to the local emulators", async () => {
    const firebase = await loadFirebase({
      NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true",
    });
    firebase.getFirebaseApp();
    firebase.getFirestoreDb();
    expect(connectAuthEmulator).toHaveBeenCalledWith(
      expect.anything(),
      "http://127.0.0.1:9099",
      { disableWarnings: true },
    );
    expect(connectFirestoreEmulator).toHaveBeenCalledWith(
      expect.anything(),
      "127.0.0.1",
      8080,
    );
  });
});
