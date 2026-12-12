"use client";

import { useEffect } from "react";
import { hasSeenHomeTour, startHomeTour } from "@/features/tour/tour";

/** Starts the home tour once, the first time a signed-in user's home has loaded. */
export function FirstRunTour({ ready }: { ready: boolean }) {
  useEffect(() => {
    if (!ready || hasSeenHomeTour()) return;
    // Let the cards settle so the first highlight lands in the right place.
    const timer = window.setTimeout(() => void startHomeTour(), 600);
    return () => window.clearTimeout(timer);
  }, [ready]);

  return null;
}
