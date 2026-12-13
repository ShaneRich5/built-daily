import type { Page } from "@playwright/test";
import {
  listSessionStatuses,
  rejectSessionWritesFor,
  usingEmulators,
} from "./support/firebase-emulators";
import { expect, signIn, signedInSkipReason, test } from "./support/signed-in";

/**
 * Regression coverage for a reported bug: a workout stuck in "in progress"
 * forever because the Finish flow (components/active-workout-from-url.tsx)
 * swallowed any Firestore write error with a bare `catch {}`, leaving the
 * session doc's status untouched and showing a misleading "sign in next
 * time" message even when the user was fully signed in.
 *
 * These tests assert the contract "saving a workout always works": either
 * the finish write succeeds, or — if it fails — the user is told the truth
 * (not a sign-in prompt) and given a real retry path that succeeds once the
 * problem clears. Nothing here should leave a session silently parked in
 * "in progress".
 */

async function startWorkoutWithOneSet(page: Page) {
  await page.getByRole("link", { name: "Start empty workout" }).click();
  await expect(page).toHaveURL(/\/workout\?s=/);

  await page.getByRole("button", { name: "Add exercise" }).first().click();
  await page
    .getByRole("searchbox", { name: "Search exercises" })
    .fill("back squat");
  await page.getByRole("button", { name: /^Barbell back squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();

  await page.getByLabel("Weight for set 1").fill("135");
  await page.getByLabel("Reps for set 1").fill("5");
}

/** Home: no resume card, and the workout listed under Recent (finished only). */
async function expectFinishedOnHome(page: Page) {
  await expect(page).toHaveURL("/");
  const recent = page.getByRole("region", { name: "Recent" });
  const card = recent.getByRole("link", { name: /1 exercise · 1 set/ });
  await expect(card).toBeVisible();
  await expect(page.getByText("In progress")).toHaveCount(0);
  return card;
}

async function deleteWorkoutFromSessionDetail(page: Page) {
  await page.getByRole("button", { name: "More actions" }).click();
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("menuitem", { name: "Delete workout" }).click();
}

test.describe("workout save resilience", () => {
  test.skip(signedInSkipReason !== null, signedInSkipReason ?? "");

  test("finishing a workout saves it and it never shows as stuck in progress", async ({
    page,
    account,
  }) => {
    await signIn(page, account);
    await startWorkoutWithOneSet(page);

    await page.getByRole("button", { name: /^Finish/ }).click();
    await expect(page.getByText("Workout saved")).toBeVisible();

    await page.getByRole("button", { name: "Done" }).click();
    const card = await expectFinishedOnHome(page);

    // Emulator runs can also check what reached Firestore, not just the UI.
    const uid = account.uid;
    if (uid) {
      await expect.poll(() => listSessionStatuses(uid)).toEqual(["completed"]);
    }

    await card.click();
    await deleteWorkoutFromSessionDetail(page);
  });

  test("a failed finish write offers a real retry instead of a misleading sign-in message", async ({
    page,
    account,
  }) => {
    // Needs the emulator to make the server reject the write; a real
    // account can't fake that safely.
    test.skip(!usingEmulators, "Needs the Firebase emulators");
    const uid = account.uid!;

    await signIn(page, account);
    await startWorkoutWithOneSet(page);

    const restoreRules = await rejectSessionWritesFor(uid);
    try {
      await page.getByRole("button", { name: /^Finish/ }).click();

      // Signed-in user, failed save: must NOT claim they weren't signed in,
      // and must offer a way to actually save the workout.
      await expect(
        page.getByText("Couldn't save", { exact: true }),
      ).toBeVisible();
      await expect(page.getByText("Sign in before finishing")).toHaveCount(0);
    } finally {
      await restoreRules();
    }

    await page.getByRole("button", { name: "Try saving again" }).click();
    await expect(page.getByText("Workout saved")).toBeVisible();
    await expect.poll(() => listSessionStatuses(uid)).toEqual(["completed"]);

    await page.getByRole("button", { name: "Done" }).click();
    const card = await expectFinishedOnHome(page);

    await card.click();
    await deleteWorkoutFromSessionDetail(page);
  });
});
