import { expect, test as base, type Page } from "@playwright/test";
import {
  createEmulatorUser,
  seedOnboardedProfile,
  usingEmulators,
} from "./firebase-emulators";

/**
 * Signed-in specs run as their own fresh Auth emulator user, with a
 * finished-onboarding profile seeded (`npm run e2e:emulators`). Without the emulators they fall back to a real
 * throwaway account from PLAYWRIGHT_TEST_EMAIL / PLAYWRIGHT_TEST_PASSWORD,
 * and skip when neither is available.
 */

export type TestAccount = {
  email: string;
  password: string;
  /** Known only for emulator users, whose data the spec can then inspect. */
  uid: string | null;
};

const realEmail = process.env.PLAYWRIGHT_TEST_EMAIL;
const realPassword = process.env.PLAYWRIGHT_TEST_PASSWORD;

/** Skip reason for signed-in specs, or null when they can run. */
export const signedInSkipReason =
  usingEmulators || (realEmail && realPassword)
    ? null
    : "Needs the Firebase emulators (npm run e2e:emulators) or PLAYWRIGHT_TEST_EMAIL / PLAYWRIGHT_TEST_PASSWORD";

export const test = base.extend<{ account: TestAccount }>({
  // `provide` is Playwright's `use` callback, renamed so the React hooks
  // lint rule doesn't mistake it for React's `use`.
  account: async ({}, provide) => {
    if (usingEmulators) {
      const user = await createEmulatorUser();
      await seedOnboardedProfile(user.uid);
      await provide(user);
    } else {
      await provide({ email: realEmail!, password: realPassword!, uid: null });
    }
  },
});

export { expect };

/** Signs in through the real email/password form on /login. */
export async function signIn(page: Page, account: TestAccount) {
  // Wait for the page's scripts: clicking before React hydrates submits the
  // form natively (to /login?) instead of signing in. Likely on a cold
  // `next dev`, which compiles each route on first request.
  await page.goto("/login", { waitUntil: "networkidle" });
  await page.getByRole("textbox", { name: "Email" }).fill(account.email);
  await page.getByRole("textbox", { name: "Password" }).fill(account.password);
  await page.locator("form").getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/");
}
