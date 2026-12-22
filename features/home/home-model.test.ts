import { describe, expect, it } from "vitest";
import { chartDay } from "@/features/home/home-model";

const nothing = { hasWorkout: false, hasActivity: false, hasPlan: false };
const today = "2026-11-13";

describe("chartDay", () => {
  it("splits a day with a workout and an activity", () => {
    expect(
      chartDay("2026-11-10", today, {
        ...nothing,
        hasWorkout: true,
        hasActivity: true,
      }),
    ).toBe("both");
  });

  it("shows a workout or an activity on its own", () => {
    expect(
      chartDay("2026-11-10", today, { ...nothing, hasWorkout: true }),
    ).toBe("workout");
    expect(
      chartDay(today, today, { ...nothing, hasActivity: true, hasPlan: true }),
    ).toBe("activity");
  });

  it("marks active and missed plans without counting them as completed", () => {
    expect(chartDay("2026-11-10", today, { ...nothing, hasPlan: true })).toBe(
      "missed",
    );
    expect(
      chartDay(today, today, { ...nothing, hasActive: true, hasPlan: true }),
    ).toBe("in_progress");
    expect(
      chartDay("2026-11-10", today, {
        ...nothing,
        hasActive: true,
        hasMissed: true,
      }),
    ).toBe("in_progress");
    expect(
      chartDay(today, today, { ...nothing, hasWorkout: true, hasActive: true }),
    ).toBe("workout");
  });

  it("falls back to today, rest, planned or ahead", () => {
    expect(chartDay(today, today, nothing)).toBe("today");
    expect(chartDay("2026-11-10", today, nothing)).toBe("rest");
    expect(chartDay("2026-11-15", today, { ...nothing, hasPlan: true })).toBe(
      "planned",
    );
    expect(chartDay("2026-11-15", today, nothing)).toBe("ahead");
  });
});
