import type { DriveStep } from "driver.js";
import { HOME_TOUR_STEPS } from "@/features/tour/tour-steps";

/** Bump the version when the tour changes enough that everyone should see it again. */
const SEEN_KEY = "built-daily:home-tour-seen:v1";

export function hasSeenHomeTour(): boolean {
  try {
    return window.localStorage.getItem(SEEN_KEY) != null;
  } catch {
    // Private mode or blocked storage: don't nag on every visit.
    return true;
  }
}

function markHomeTourSeen() {
  try {
    window.localStorage.setItem(SEEN_KEY, new Date().toISOString());
  } catch {
    // Nothing to do; the tour just may show again next time.
  }
}

/** Keeps steps with no element (intro cards) and those whose element is on the page. */
export function stepsOnPage(steps: DriveStep[]): DriveStep[] {
  return steps.filter(
    (step) =>
      typeof step.element !== "string" ||
      document.querySelector(step.element) != null,
  );
}

/**
 * Runs the home tour. driver.js loads on demand, so it costs nothing for
 * people who never see the tour.
 */
export async function startHomeTour() {
  const { driver } = await import("driver.js");

  const tour = driver({
    steps: stepsOnPage(HOME_TOUR_STEPS),
    popoverClass: "built-daily-tour",
    showProgress: true,
    progressText: "{{current}} of {{total}}",
    nextBtnText: "Next",
    prevBtnText: "Back",
    doneBtnText: "Done",
    stagePadding: 6,
    stageRadius: 16,
    overlayOpacity: 0.55,
    smoothScroll: true,
    // Closing early counts as seen: the tour is a nudge, not a gate.
    onDestroyed: markHomeTourSeen,
  });
  tour.drive();
}
