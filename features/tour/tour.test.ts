import { afterEach, describe, expect, it } from "vitest";
import { hasSeenHomeTour, stepsOnPage } from "@/features/tour/tour";
import { HOME_TOUR_STEPS } from "@/features/tour/tour-steps";

afterEach(() => {
  document.body.innerHTML = "";
  window.localStorage.clear();
});

describe("stepsOnPage", () => {
  it("keeps intro steps and drops steps whose element is missing", () => {
    document.body.innerHTML = '<section data-tour="home-start"></section>';
    const steps = stepsOnPage(HOME_TOUR_STEPS);
    expect(steps.map((s) => s.element ?? "intro")).toEqual([
      "intro",
      '[data-tour="home-start"]',
    ]);
  });
});

describe("hasSeenHomeTour", () => {
  it("is false until the seen flag is stored", () => {
    expect(hasSeenHomeTour()).toBe(false);
    window.localStorage.setItem("built-daily:home-tour-seen:v1", "x");
    expect(hasSeenHomeTour()).toBe(true);
  });
});
