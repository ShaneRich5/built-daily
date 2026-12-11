import { describe, expect, it } from "vitest";
import {
  removeLinesFromSession,
  sessionLineIsNotStarted,
} from "@/lib/session-line-removal";
import type {
  SessionLine,
  SetLog,
  WorkoutSessionDoc,
} from "@/lib/workout-types";

function set(values: Partial<SetLog> = {}): SetLog {
  return {
    weight: null,
    reps: null,
    durationSec: null,
    timedSetSec: null,
    paceMph: null,
    inclinePercent: null,
    resistanceLevel: null,
    distanceMiles: null,
    note: null,
    ...values,
  };
}

function line(lineId: string, name: string, sets: SetLog[]): SessionLine {
  return {
    lineId,
    exerciseId: lineId,
    nameSnapshot: name,
    metric: "weight_reps",
    sets,
  };
}

function session(lines: SessionLine[]): WorkoutSessionDoc {
  return {
    status: "completed",
    title: "Chest & Arms",
    planId: null,
    workoutDate: "2026-12-09",
    workoutTime: null,
    startedAt: new Date("2026-12-10T02:57:12Z"),
    endedAt: new Date("2026-12-10T05:16:44Z"),
    activeDurationSec: null,
    workoutNote: "Keep 1–2 reps in reserve.",
    exerciseNotesByLineId: { a: "3 × 8–10", c: "maybe" },
    lines,
    exerciseCount: lines.length,
    setCount: lines.reduce((total, l) => total + l.sets.length, 0),
    previewExerciseNames: lines.slice(0, 3).map((l) => l.nameSnapshot),
  };
}

describe("sessionLineIsNotStarted", () => {
  it("is true for blank sets that were never checked off", () => {
    expect(
      sessionLineIsNotStarted(line("a", "Fly", [set({ done: false })])),
    ).toBe(true);
    expect(sessionLineIsNotStarted(line("a", "Fly", []))).toBe(true);
  });

  it("is false once a set has values or is checked off", () => {
    expect(
      sessionLineIsNotStarted(
        line("a", "Bench", [set({ weight: 90, reps: 8 })]),
      ),
    ).toBe(false);
    expect(
      sessionLineIsNotStarted(line("a", "Plank", [set({ done: true })])),
    ).toBe(false);
    // Typed in but not checked off still counts as logged.
    expect(
      sessionLineIsNotStarted(
        line("a", "Row", [set({ reps: 10, done: false })]),
      ),
    ).toBe(false);
  });
});

describe("removeLinesFromSession", () => {
  const doc = session([
    line("a", "Smith incline", [
      set({ weight: 110, reps: 6 }),
      set({ weight: 100, reps: 5 }),
    ]),
    line("b", "Chest fly", [set()]),
    line("c", "Leg press", [set()]),
    line("d", "Tricep pushdown", [set({ weight: 70, reps: 8 })]),
  ]);

  it("drops the lines and their notes, and recomputes the totals", () => {
    const next = removeLinesFromSession(doc, ["b", "c"]);
    expect(next.lines.map((l) => l.lineId)).toEqual(["a", "d"]);
    expect(next.exerciseNotesByLineId).toEqual({ a: "3 × 8–10" });
    expect(next.exerciseCount).toBe(2);
    expect(next.setCount).toBe(3);
    expect(next.previewExerciseNames).toEqual([
      "Smith incline",
      "Tricep pushdown",
    ]);
  });

  it("keeps everything else about the workout", () => {
    const next = removeLinesFromSession(doc, ["b"]);
    expect(next.title).toBe(doc.title);
    expect(next.workoutNote).toBe(doc.workoutNote);
    expect(next.startedAt).toBe(doc.startedAt);
    expect(next.endedAt).toBe(doc.endedAt);
    expect(next.status).toBe("completed");
  });

  it("clears the notes map when no notes are left", () => {
    expect(
      removeLinesFromSession(doc, ["a", "c"]).exerciseNotesByLineId,
    ).toBeNull();
  });

  it("ignores ids that aren't in the workout", () => {
    expect(removeLinesFromSession(doc, ["zzz"]).lines).toHaveLength(4);
  });
});
