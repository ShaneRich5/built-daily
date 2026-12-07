import { describe, expect, it } from "vitest";
import type { SessionLine, SetLog } from "@/lib/workout-types";
import { exerciseInputSchema } from "./create-server";
import { addLine, patchLine } from "./exercise-lines";
import { sortByWorkoutDate, type SessionSummaryJson } from "./firestore";
import {
  planToJson,
  scheduledWorkoutToJson,
  starterPlanToJson,
} from "./planner";
import { buildSessionLines, dropUntouchedMaybes } from "./session-writer";

const set = (patch: Partial<SetLog> = {}): SetLog => ({
  weight: null,
  reps: null,
  durationSec: null,
  timedSetSec: null,
  paceMph: null,
  inclinePercent: null,
  resistanceLevel: null,
  distanceMiles: null,
  note: null,
  ...patch,
});

const bench: SessionLine = {
  lineId: "line-bench",
  exerciseId: "bench",
  nameSnapshot: "Bench press",
  metric: "weight_reps",
  sets: [
    set({ weight: 135, reps: 8, done: true, timedSetSec: 40, note: "easy" }),
    set({ weight: 145, reps: 6, done: false }),
  ],
  section: "maybe",
  alternates: [
    { exerciseId: "dip", nameSnapshot: "Dip", metric: "bodyweight_reps" },
  ],
};
const custom: SessionLine = {
  lineId: "line-custom",
  exerciseId: "custom-1",
  nameSnapshot: "Band thing",
  metric: "bodyweight_reps",
  sets: [],
};
const existing = {
  lines: [bench, custom],
  exerciseNotesByLineId: { "line-bench": "Elbows in" },
};

describe("exercise input", () => {
  const parses = (section?: string) =>
    exerciseInputSchema.safeParse({ exerciseId: "bench", sets: [], section })
      .success;

  it("takes plan, maybe or nothing, and rejects any other section", () => {
    expect([parses("plan"), parses("maybe"), parses()]).toEqual([
      true,
      true,
      true,
    ]);
    expect(parses("later")).toBe(false);
  });
});

describe("buildSessionLines", () => {
  it("puts new exercises in their section, Plan by default", () => {
    const { lines } = buildSessionLines([
      { exerciseId: "bench", sets: [] },
      { exerciseId: "row", section: "maybe", sets: [] },
    ]);
    expect(lines.map((line) => line.section)).toEqual([undefined, "maybe"]);
    // Firestore rejects undefined, so a plan line has no section key at all.
    expect("section" in lines[0]!).toBe(false);
  });

  it("keeps everything the caller didn't send on an existing line", () => {
    const built = buildSessionLines(
      [
        {
          exerciseId: "bench",
          sets: [
            { weight: 135, reps: 8 },
            { weight: 145, reps: 6 },
          ],
        },
      ],
      existing,
    );
    expect(built.lines).toEqual([bench]);
    expect(built.exerciseNotesByLineId).toEqual({ "line-bench": "Elbows in" });
  });

  it("moves a line to Plan without touching its sets", () => {
    const { lines } = buildSessionLines(
      [
        {
          exerciseId: "bench",
          section: "plan",
          sets: [
            { weight: 135, reps: 8 },
            { weight: 145, reps: 6 },
          ],
        },
      ],
      existing,
    );
    expect("section" in lines[0]!).toBe(false);
    expect(lines[0]!.sets).toEqual(bench.sets);
  });

  it("treats a set with new numbers as a new set", () => {
    const { lines } = buildSessionLines(
      [{ exerciseId: "bench", sets: [{ weight: 140, reps: 8 }] }],
      existing,
    );
    expect(lines[0]!.sets).toEqual([set({ weight: 140, reps: 8 })]);
  });

  it("accepts a custom exercise the session already has, and no other", () => {
    const input = [{ exerciseId: "custom-1", sets: [{ reps: 10 }] }];
    expect(buildSessionLines(input, existing).lines[0]!.lineId).toBe(
      "line-custom",
    );
    expect(buildSessionLines(input).unknownExerciseIds).toEqual(["custom-1"]);
  });
});

describe("dropUntouchedMaybes", () => {
  it("drops only maybes with nothing logged, and their notes", () => {
    const untouched: SessionLine = {
      ...bench,
      lineId: "line-untouched",
      sets: [set()],
    };
    const result = dropUntouchedMaybes({
      lines: [bench, custom, untouched],
      exerciseNotesByLineId: { "line-bench": "keep", "line-untouched": "drop" },
    });
    expect(result.lines).toEqual([bench, custom]);
    expect(result.exerciseNotesByLineId).toEqual({ "line-bench": "keep" });
  });
});

describe("patchLine", () => {
  it("changes the section and leaves sets, alternates and order alone", () => {
    const result = patchLine(existing, "line-bench", { section: "plan" });
    if (!result.ok) throw new Error(result.error);
    const { section: _section, ...benchInPlan } = bench;
    expect(result.content.lines).toEqual([benchInPlan, custom]);
    expect(result.content.exerciseNotesByLineId).toEqual(
      existing.exerciseNotesByLineId,
    );
  });

  it("clears a note, and refuses an unknown line", () => {
    const cleared = patchLine(existing, "line-bench", { note: " " });
    expect(cleared.ok && cleared.content.exerciseNotesByLineId).toBeNull();
    expect(patchLine(existing, "nope", { section: "plan" }).ok).toBe(false);
  });
});

describe("addLine", () => {
  it("appends a maybe and keeps the rest", () => {
    const result = addLine(existing, {
      exerciseId: "row",
      section: "maybe",
      sets: [],
    });
    if (!result.ok) throw new Error(result.error);
    expect(result.content.lines.slice(0, 2)).toEqual(existing.lines);
    expect(result.content.lines[2]).toMatchObject({
      exerciseId: "row",
      section: "maybe",
    });
  });

  it("refuses an exercise that's already there, so a retry can't double it", () => {
    expect(addLine(existing, { exerciseId: "bench", sets: [] }).ok).toBe(false);
  });
});

describe("sortByWorkoutDate", () => {
  const row = (
    id: string,
    workoutDate: string | null,
    startedAt: string,
  ): SessionSummaryJson => ({
    id,
    status: "completed",
    title: id,
    planId: null,
    workoutDate,
    workoutTime: null,
    startedAt,
    endedAt: null,
    exerciseCount: 0,
    setCount: 0,
    previewExerciseNames: [],
  });

  it("goes by journal day, falling back to the start time", () => {
    const sorted = sortByWorkoutDate([
      row("sep27", "2026-09-27", "2026-10-07T12:00:00.000Z"),
      row("undated-oct8", null, "2026-10-08T12:00:00.000Z"),
      row("oct6-am", "2026-10-06", "2026-10-06T12:00:00.000Z"),
      row("oct6-pm", "2026-10-06", "2026-10-06T20:00:00.000Z"),
    ]);
    expect(sorted.map((s) => s.id)).toEqual([
      "undated-oct8",
      "oct6-pm",
      "oct6-am",
      "sep27",
    ]);
  });
});

describe("planner output", () => {
  it("reads older entries as planned and names the exercises", () => {
    expect(
      scheduledWorkoutToJson("e1", {
        dateKey: "2026-12-08",
        label: "Push day",
        planId: "",
        exerciseIds: ["bench"],
        sessionId: "ignored-unless-completed",
      }),
    ).toMatchObject({
      date: "2026-12-08",
      status: "planned",
      planId: null,
      sessionId: null,
      exercises: [{ exerciseId: "bench" }],
    });
  });

  it("resolves starter templates and spells out each section", () => {
    expect(starterPlanToJson("starter-push")?.exercises.length).toBeGreaterThan(
      0,
    );
    expect(starterPlanToJson("nope")).toBeNull();
    const plan = planToJson("p1", {
      name: "Push",
      createdAt: new Date(0),
      updatedAt: new Date(0),
      source: "custom",
      lines: [{ ...bench }, { ...custom }],
    });
    expect(plan.exercises.map((ex) => ex.section)).toEqual(["maybe", "plan"]);
  });
});
