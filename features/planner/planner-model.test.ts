import { describe, expect, it } from "vitest";
import type { PlannerDayMarkers } from "@/lib/planner-list-items";
import { dayFill } from "@/features/planner/planner-model";

const none: PlannerDayMarkers = {
  hasWorkout: false,
  hasPlan: false,
  hasReminder: false,
  hasActivity: false,
};

describe("dayFill", () => {
  it("is empty with no markers or nothing logged", () => {
    expect(dayFill(undefined)).toBeNull();
    expect(dayFill({ ...none, hasPlan: true, hasReminder: true })).toBeNull();
  });

  it("fills a workout or an activity day", () => {
    expect(dayFill({ ...none, hasWorkout: true })).toBe("workout");
    expect(dayFill({ ...none, hasActivity: true })).toBe("activity");
  });

  it("keeps both when a day has a workout and an activity", () => {
    expect(dayFill({ ...none, hasWorkout: true, hasActivity: true })).toBe(
      "both",
    );
    expect(
      dayFill({ ...none, hasWorkout: true, hasActivity: true, hasPlan: true }),
    ).toBe("both");
  });
});
