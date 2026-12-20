import {
  clearEmulatorData,
  usingEmulators,
} from "./support/firebase-emulators";

/**
 * Starts each emulator run from empty Auth and Firestore data, so runs
 * against a long-lived `npm run emulators` don't pile up users and sessions.
 * (`npm run e2e:emulators` starts fresh emulators anyway.)
 */
export default async function globalSetup() {
  if (usingEmulators) await clearEmulatorData();
}
