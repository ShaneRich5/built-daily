import { describe, expect, it } from "vitest";
import { dayState } from "@/features/home/home-model";

describe("dayState", () => {
  it("shows both when a day has a workout and an activity", () => {
    expect(dayState(true, true, false)).toBe("both");
    expect(dayState(true, true, true)).toBe("both");
  });

  it("shows a workout or an activity on its own", () => {
    expect(dayState(true, false, false)).toBe("workout");
    expect(dayState(false, true, true)).toBe("activity");
  });

  it("falls back to planned, then empty", () => {
    expect(dayState(false, false, true)).toBe("planned");
    expect(dayState(false, false, false)).toBe("empty");
  });
});
