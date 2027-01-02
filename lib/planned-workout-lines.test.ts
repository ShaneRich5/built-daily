import { describe, expect, it } from "vitest";
import { editEntryHref } from "@/lib/planner-list-items";
import {
  plannedWorkoutLines,
  uniqueExerciseLines,
} from "@/lib/planned-workout-lines";
import type { PlanLine } from "@/lib/workout-types";

function line(exerciseId: string, patch: Partial<PlanLine> = {}): PlanLine {
  return {
    lineId: `line-${exerciseId}`,
    exerciseId,
    nameSnapshot: exerciseId,
    metric: "weight_reps",
    targetSets: 3,
    notes: null,
    ...patch,
  };
}

describe("plannedWorkoutLines", () => {
  it("keeps the day's order and takes sets and notes from the template", () => {
    const lines = plannedWorkoutLines(
      { exerciseIds: ["lat-pulldown", "dip-machine"] },
      [line("dip-machine", { notes: "Seat 4" }), line("lat-pulldown")],
    );
    expect(lines.map((l) => l.exerciseId)).toEqual([
      "lat-pulldown",
      "dip-machine",
    ]);
    expect(lines[1]?.notes).toBe("Seat 4");
  });

  it("prefers the day's own lines over the template's", () => {
    const [own] = plannedWorkoutLines(
      {
        exerciseIds: ["lat-pulldown"],
        carriedLines: [line("lat-pulldown", { targetSets: 5 })],
      },
      [line("lat-pulldown")],
    );
    expect(own?.targetSets).toBe(5);
  });

  it("falls back to the catalog at one set, and drops what it can't name", () => {
    const lines = plannedWorkoutLines(
      { exerciseIds: ["lat-pulldown", "custom-gone"] },
      [],
    );
    expect(lines).toMatchObject([
      { exerciseId: "lat-pulldown", targetSets: 1 },
    ]);
  });
});

it("lists each exercise once, keeping the first", () => {
  const lines = uniqueExerciseLines([
    line("lat-pulldown", { targetSets: 4 }),
    line("dip-machine"),
    line("lat-pulldown"),
  ]);
  expect(lines.map((l) => [l.exerciseId, l.targetSets])).toEqual([
    ["lat-pulldown", 4],
    ["dip-machine", 3],
  ]);
});

describe("editEntryHref", () => {
  const entry = {
    id: "e1",
    status: "planned" as const,
    exerciseIds: ["lat-pulldown"],
  };

  it("links open workouts to their own editor", () => {
    expect(editEntryHref(entry)).toBe("/planner/e1");
  });

  it("leaves out reminders, finished workouts and plans together", () => {
    expect(editEntryHref({ ...entry, exerciseIds: [] })).toBeNull();
    expect(editEntryHref({ ...entry, status: "completed" })).toBeNull();
    expect(editEntryHref({ ...entry, sharedPlanId: "p1" })).toBeNull();
  });
});
