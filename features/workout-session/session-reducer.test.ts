import { describe, expect, it } from "vitest";
import {
  sessionReducer,
  type SessionState,
} from "@/features/workout-session/session-reducer";
import {
  row,
  sessionExercise,
} from "@/features/workout-session/story-fixtures";

function state(openLineId: string | null): SessionState {
  return {
    title: "",
    workoutDate: "",
    workoutTime: "",
    workoutNote: "",
    openLineId,
    exercises: ["a", "b", "c", "d", "e"].map((id) =>
      sessionExercise(id, "bench", [row()]),
    ),
  };
}

const ids = (s: SessionState) => s.exercises.map((item) => item.lineId);

describe("removeExercises", () => {
  it("removes every picked exercise at once", () => {
    const next = sessionReducer(state(null), {
      type: "removeExercises",
      lineIds: ["b", "d", "e"],
    });
    expect(ids(next)).toEqual(["a", "c"]);
  });

  it("keeps the open card when it isn't removed", () => {
    const next = sessionReducer(state("a"), {
      type: "removeExercises",
      lineIds: ["b", "c"],
    });
    expect(next.openLineId).toBe("a");
  });

  it("opens the next remaining card when the open one is removed", () => {
    const next = sessionReducer(state("b"), {
      type: "removeExercises",
      lineIds: ["b", "c"],
    });
    expect(next.openLineId).toBe("d");
  });

  it("falls back to the last card when nothing comes after", () => {
    const next = sessionReducer(state("d"), {
      type: "removeExercises",
      lineIds: ["d", "e"],
    });
    expect(next.openLineId).toBe("c");
  });

  it("closes the card when everything is removed", () => {
    const next = sessionReducer(state("a"), {
      type: "removeExercises",
      lineIds: ["a", "b", "c", "d", "e"],
    });
    expect(next.exercises).toEqual([]);
    expect(next.openLineId).toBeNull();
  });

  it("leaves state untouched for unknown ids", () => {
    const before = state("a");
    expect(
      sessionReducer(before, { type: "removeExercises", lineIds: ["zzz"] }),
    ).toBe(before);
  });

  it("still removes a single exercise the old way", () => {
    const next = sessionReducer(state("c"), {
      type: "removeExercise",
      lineId: "c",
    });
    expect(ids(next)).toEqual(["a", "b", "d", "e"]);
    expect(next.openLineId).toBe("d");
  });
});
