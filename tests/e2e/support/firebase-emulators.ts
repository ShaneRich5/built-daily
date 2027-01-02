import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Talks to the Firebase Local Emulator Suite over its REST APIs, so e2e specs
 * can make their own users and inspect or clear data without a real account
 * or a service account. Only ever points at the local emulators.
 */

/** Same id as EMULATOR_PROJECT_ID in lib/firebase.ts and the npm scripts. */
export const EMULATOR_PROJECT_ID = "demo-built-daily";

/** True when the app under test was started against the emulators. */
export const usingEmulators =
  process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === "true";

// `firebase emulators:exec` sets these for the command it runs; the defaults
// match firebase.json for runs against `npm run emulators`.
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099";
const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";

const firestoreDatabase = `projects/${EMULATOR_PROJECT_ID}/databases/(default)`;
/** Standard Firestore REST API, served by the emulator. */
const firestoreDocuments = `http://${firestoreHost}/v1/${firestoreDatabase}/documents`;

export type EmulatorUser = { uid: string; email: string; password: string };

async function expectOk(response: Response, what: string): Promise<Response> {
  if (!response.ok) {
    throw new Error(
      `${what} failed (${response.status}): ${await response.text()}. ` +
        "Are the emulators running? Use `npm run e2e:emulators`.",
    );
  }
  return response;
}

/** A fresh email/password account on the Auth emulator, unique per call. */
export async function createEmulatorUser(): Promise<EmulatorUser> {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const email = `e2e-${id}@example.com`;
  const password = "emulator-only-password";
  // The Auth emulator accepts any API key.
  const response = await expectOk(
    await fetch(
      `http://${authHost}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
      },
    ),
    "Creating an Auth emulator user",
  );
  const { localId } = (await response.json()) as { localId: string };
  return { uid: localId, email, password };
}

/**
 * Writes a finished-onboarding profile for `uid`, as the app would after
 * onboarding, so the onboarding gate doesn't redirect away from home.
 * Bypasses rules (`Bearer owner` is the emulator's admin token).
 */
export async function seedOnboardedProfile(uid: string): Promise<void> {
  const now = { timestampValue: new Date().toISOString() };
  await expectOk(
    await fetch(`${firestoreDocuments}/users/${uid}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer owner",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        fields: {
          displayName: { stringValue: "E2E Tester" },
          timezone: { stringValue: "UTC" },
          units: { stringValue: "imperial" },
          onboardingCompletedAt: now,
          createdAt: now,
          updatedAt: now,
        },
      }),
    }),
    "Seeding a user profile in the Firestore emulator",
  );
}

/** Deletes every Auth emulator account and every Firestore emulator document. */
export async function clearEmulatorData(): Promise<void> {
  await expectOk(
    await fetch(
      `http://${authHost}/emulator/v1/projects/${EMULATOR_PROJECT_ID}/accounts`,
      { method: "DELETE" },
    ),
    "Clearing Auth emulator accounts",
  );
  await expectOk(
    await fetch(
      `http://${firestoreHost}/emulator/v1/${firestoreDatabase}/documents`,
      { method: "DELETE" },
    ),
    "Clearing Firestore emulator documents",
  );
}

type FirestoreRestValue = { stringValue?: string };
type FirestoreRestDocument = {
  name: string;
  fields?: Record<string, FirestoreRestValue>;
};

/** Reads the given user's workout session statuses, bypassing rules. */
export async function listSessionStatuses(uid: string): Promise<string[]> {
  const response = await expectOk(
    await fetch(`${firestoreDocuments}/users/${uid}/sessions`, {
      headers: { Authorization: "Bearer owner" },
    }),
    "Reading sessions from the Firestore emulator",
  );
  const { documents = [] } = (await response.json()) as {
    documents?: FirestoreRestDocument[];
  };
  return documents.map((d) => d.fields?.status?.stringValue ?? "");
}

const rulesPath = path.resolve(__dirname, "../../../firestore.rules");

async function loadFirestoreRules(rules: string): Promise<void> {
  await expectOk(
    await fetch(
      `http://${firestoreHost}/emulator/v1/projects/${EMULATOR_PROJECT_ID}:securityRules`,
      {
        method: "PUT",
        body: JSON.stringify({ rules: { files: [{ content: rules }] } }),
      },
    ),
    "Loading Firestore emulator rules",
  );
}

/**
 * Makes the Firestore emulator reject this user's workout session writes,
 * the way a real failed save looks to the app (a network outage alone only
 * queues the write offline). Other users are unaffected, so specs running
 * in parallel keep working. Call the returned function to restore the
 * repo's firestore.rules.
 */
export async function rejectSessionWritesFor(
  uid: string,
): Promise<() => Promise<void>> {
  const rules = readFileSync(rulesPath, "utf8");
  const anchor = /(function validWorkoutSessionWrite\(\) \{[^}]*?return )/;
  if (!anchor.test(rules)) {
    throw new Error(
      "rejectSessionWritesFor: validWorkoutSessionWrite() not found in firestore.rules",
    );
  }
  await loadFirestoreRules(
    rules.replace(anchor, `$1request.auth.uid != '${uid}' && `),
  );
  return () => loadFirestoreRules(rules);
}

/** A Firestore REST `fields` map. */
type FirestoreRestFields = Record<string, unknown>;

/** Writes one of the user's documents, bypassing rules. */
export async function seedUserDoc(
  uid: string,
  docPath: string,
  fields: FirestoreRestFields,
): Promise<void> {
  await expectOk(
    await fetch(`${firestoreDocuments}/users/${uid}/${docPath}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer owner",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ fields }),
    }),
    `Seeding ${docPath} in the Firestore emulator`,
  );
}

/** Reads one of the user's documents' raw REST fields, bypassing rules. */
export async function readUserDoc(
  uid: string,
  docPath: string,
): Promise<FirestoreRestFields> {
  const response = await expectOk(
    await fetch(`${firestoreDocuments}/users/${uid}/${docPath}`, {
      headers: { Authorization: "Bearer owner" },
    }),
    `Reading ${docPath} from the Firestore emulator`,
  );
  const { fields = {} } = (await response.json()) as {
    fields?: FirestoreRestFields;
  };
  return fields;
}
