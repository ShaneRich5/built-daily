import { addDaysToDateKey } from "@/lib/calendar-views";
import { localDateKeyFromMs } from "@/lib/workout-date";
import {
  readUserDoc,
  seedUserDoc,
  usingEmulators,
} from "./support/firebase-emulators";
import { expect, signIn, test } from "./support/signed-in";

const str = (stringValue: string) => ({ stringValue });
const list = (values: unknown[]) => ({ arrayValue: { values } });
const now = { timestampValue: "2026-12-01T12:00:00Z" };

const EXERCISES = [
  ["dip-machine", "Triceps dip machine"],
  ["lat-pulldown", "Lat pulldown"],
] as const;

function plannedEntry(dateKey: string) {
  return {
    dateKey: str(dateKey),
    label: str("Back & Arms"),
    planId: str("back-arms"),
    exerciseIds: list(EXERCISES.map(([id]) => str(id))),
    status: str("planned"),
    sessionId: { nullValue: null },
    createdAt: now,
  };
}

/** A template is a starting point: editing one planned day must not touch it. */
test("editing a planned workout changes that day only", async ({
  page,
  account,
}) => {
  test.skip(!usingEmulators, "Needs the Firebase emulators");
  const uid = account.uid!;
  const today = localDateKeyFromMs(Date.now());

  await seedUserDoc(uid, "plans/back-arms", {
    name: str("Back & Arms"),
    source: str("custom"),
    createdAt: now,
    updatedAt: now,
    lines: list(
      EXERCISES.map(([id, name]) => ({
        mapValue: {
          fields: {
            lineId: str(`line-${id}`),
            exerciseId: str(id),
            nameSnapshot: str(name),
            metric: str("weight_reps"),
            targetSets: { integerValue: "3" },
          },
        },
      })),
    ),
  });
  await seedUserDoc(uid, "scheduledWorkouts/this-one", plannedEntry(today));
  await seedUserDoc(
    uid,
    "scheduledWorkouts/next-week",
    plannedEntry(addDaysToDateKey(today, 7)),
  );
  const template = await readUserDoc(uid, "plans/back-arms");
  const nextWeek = await readUserDoc(uid, "scheduledWorkouts/next-week");

  await signIn(page, account);
  await page.goto("/planner");
  await page
    .getByRole("button", { name: /Back & Arms/ })
    .filter({ hasText: "2 exercises" })
    .click();
  await page.getByRole("link", { name: "Edit workout" }).click();
  await expect(page).toHaveURL("/planner/this-one");
  await expect(
    page.getByText("Your Back & Arms template stays the same."),
  ).toBeVisible();

  // Swap the dip machine for squats, and do four sets of pulldowns.
  page.once("dialog", (dialog) => void dialog.accept());
  await page
    .getByRole("button", { name: "Actions for Triceps dip machine" })
    .click();
  await page.getByRole("menuitem", { name: "Remove" }).click();
  await page
    .getByRole("group", { name: "Target sets for Lat pulldown" })
    .getByRole("button", { name: "More sets" })
    .click();
  await page.getByRole("button", { name: "Add to plan" }).click();
  await page
    .getByRole("searchbox", { name: "Search exercises" })
    .fill("back squat");
  await page.getByRole("button", { name: /^Barbell back squat/ }).click();
  await page.getByRole("button", { name: "Add 1 exercise" }).click();
  await page.getByRole("button", { name: "Save this workout" }).click();
  await expect(page).toHaveURL("/planner");

  expect(await readUserDoc(uid, "plans/back-arms")).toEqual(template);
  expect(await readUserDoc(uid, "scheduledWorkouts/next-week")).toEqual(
    nextWeek,
  );

  // The workout starts with the edits.
  await page
    .getByRole("button", { name: /Back & Arms/ })
    .filter({ hasText: "2 exercises" })
    .click();
  await page.getByRole("link", { name: "Start now" }).click();
  await expect(page).toHaveURL(/\/workout\?s=/);
  await expect(page.getByText("Barbell back squat").first()).toBeVisible();
  await expect(page.getByText("Triceps dip machine")).toHaveCount(0);
  await expect(page.getByLabel("Weight for set 4").first()).toBeVisible();
});
