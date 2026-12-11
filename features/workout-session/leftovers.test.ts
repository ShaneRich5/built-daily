import { describe, expect, it } from "vitest";
import { mergeCarriedLines } from "@/lib/carried-lines";
import { getCatalogExerciseById } from "@/lib/exercise-catalog";
import { parsePlanLines, planLineToFirestore } from "@/lib/plan-mapper";
import { buildEntryHref } from "@/lib/planner-list-items";
import {
  buildLeftoverPlan,
  defaultDestination,
  defaultLeftoverChoice,
  leftoverExercises,
  leftoverSummary,
  setsLeft,
  type LeftoverDestination,
  type PlannedDay,
} from "@/features/workout-session/leftovers";
import {
  emptySetRow,
  type SessionExercise,
  type SetRow,
} from "@/features/workout-session/session-model";

const blank = emptySetRow();
const done: SetRow = { ...blank, weight: "100", reps: "8", done: true };
const typed: SetRow = { ...done, done: false };

function item(
  id: string,
  sets: SetRow[],
  patch: Partial<SessionExercise> = {},
): SessionExercise {
  return {
    lineId: `line-${id}`,
    exercise: getCatalogExerciseById(id) ?? {
      id,
      name: id,
      metric: "bodyweight_reps",
    },
    sets,
    note: "",
    section: "plan",
    alternates: [],
    ...patch,
  };
}

const pushDay: PlannedDay = {
  entryId: "e1",
  label: "Push day",
  dateKey: "2026-12-14",
  planId: "push",
  exerciseIds: ["bench"],
};
const tomorrow: LeftoverDestination = { kind: "day", dateKey: "2026-12-08" };
const workout = { title: "Push day", startedAtMs: 1000 };

describe("setsLeft", () => {
  it("counts whole exercises, partial ones, and nothing for finished ones", () => {
    expect(setsLeft(item("bench", [blank, blank, blank]))).toBe(3);
    expect(setsLeft(item("bench", [done, done, blank]))).toBe(1);
    expect(setsLeft(item("bench", [done, typed]))).toBe(1);
    expect(setsLeft(item("bench", [done, done]))).toBe(0);
  });

  it("treats numbers with no set checked as logged", () => {
    expect(setsLeft(item("bench", [typed, typed]))).toBe(0);
  });

  it("finds nothing left in a finished workout", () => {
    expect(leftoverExercises([item("bench", [done])])).toEqual([]);
  });
});

describe("defaults", () => {
  it("leaves maybes out unless chosen", () => {
    const maybe = item("ohp", [blank], { section: "maybe" });
    expect(defaultLeftoverChoice(maybe, true)).toBe("drop");
    expect(defaultLeftoverChoice(item("ohp", [blank]), true)).toBe("next");
    expect(defaultLeftoverChoice(item("ohp", [blank]), false)).toBe("later");
  });

  it("points at the template's next day, else tomorrow", () => {
    expect(defaultDestination([pushDay], "push", "2026-12-07")).toEqual({
      kind: "planned",
      day: pushDay,
    });
    expect(defaultDestination([pushDay], null, "2026-12-07")).toEqual(tomorrow);
  });
});

describe("buildLeftoverPlan", () => {
  it("copies only the sets left, with note, section and alternates", () => {
    const pecDeck = getCatalogExerciseById("pec-deck")!;
    const items = [
      item("cable-fly", [done, blank, blank], {
        note: "Slow",
        alternates: [pecDeck],
      }),
      item("ohp", [blank], { section: "maybe" }),
      item("squat", [blank]),
    ];
    const plan = buildLeftoverPlan(
      items,
      { "line-cable-fly": "next", "line-ohp": "next", "line-squat": "drop" },
      tomorrow,
      workout,
    );
    expect(plan.nextLines).toHaveLength(2);
    expect(plan.nextLines[0]).toMatchObject({
      exerciseId: "cable-fly",
      targetSets: 2,
      notes: "Slow",
      alternates: [{ exerciseId: "pec-deck" }],
    });
    expect(plan.nextLines[1]!.section).toBe("maybe");
    expect(plan.laterLines).toEqual([]);
    // What's stored reads back the same.
    expect(parsePlanLines(plan.nextLines.map(planLineToFirestore))).toEqual(
      plan.nextLines,
    );
  });

  it("skips what the planned workout already has, and says what it did", () => {
    const plan = buildLeftoverPlan(
      [item("bench", [blank]), item("ohp", [blank]), item("squat", [blank])],
      { "line-bench": "next", "line-ohp": "next", "line-squat": "later" },
      { kind: "planned", day: pushDay },
      workout,
    );
    expect(plan.nextLines.map((line) => line.exerciseId)).toEqual(["ohp"]);
    expect(leftoverSummary(plan)).toBe(
      "1 exercise added to Push day on Mon, Dec 14. 1 exercise added to Unscheduled.",
    );
  });

  it("is empty when everything is dropped", () => {
    const plan = buildLeftoverPlan(
      [item("bench", [blank])],
      { "line-bench": "drop" },
      tomorrow,
      workout,
    );
    expect(leftoverSummary(plan)).toBe("");
  });
});

describe("mergeCarriedLines", () => {
  const { nextLines } = buildLeftoverPlan(
    [item("ohp", [blank, blank])],
    { "line-ohp": "next" },
    tomorrow,
    workout,
  );

  it("adds to the end once, however often it runs", () => {
    const first = mergeCarriedLines(
      { exerciseIds: ["bench"], carriedLines: [] },
      nextLines,
    );
    expect(first?.exerciseIds).toEqual(["bench", "ohp"]);
    expect(mergeCarriedLines(first!, nextLines)).toBeNull();
  });

  it("links the entry so the workout opens with the carried sets", () => {
    const entry = {
      id: "e1",
      label: "Push day",
      planId: null,
      exerciseIds: ["ohp"],
    };
    expect(buildEntryHref(entry)).not.toContain("c=e1");
    expect(buildEntryHref({ ...entry, carriedLines: nextLines })).toContain(
      "c=e1",
    );
  });
});
