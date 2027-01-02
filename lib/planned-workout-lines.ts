import { planLineFromCatalogExercise } from "@/lib/plan-mapper";
import type { ScheduledWorkoutEntry } from "@/lib/planner-types";
import type { PlanLine } from "@/lib/workout-types";

/**
 * The exercises a planned workout would start with, in its order. Sets, notes
 * and alternates come from the day's own lines first, then the template, the
 * same way starting the workout reads them (`active-workout-from-url`).
 */
export function plannedWorkoutLines(
  entry: Pick<ScheduledWorkoutEntry, "exerciseIds" | "carriedLines">,
  templateLines: PlanLine[],
): PlanLine[] {
  const sources = [...(entry.carriedLines ?? []), ...templateLines];
  return entry.exerciseIds.flatMap((id) => {
    const line =
      sources.find((candidate) => candidate.exerciseId === id) ??
      planLineFromCatalogExercise(id, 1);
    // No target means the workout opens with one set, so show one.
    return line ? [{ ...line, targetSets: line.targetSets ?? 1 }] : [];
  });
}

/** A planned workout lists each exercise once; the first one wins. */
export function uniqueExerciseLines(lines: PlanLine[]): PlanLine[] {
  const seen = new Set<string>();
  return lines.filter((line) => {
    if (seen.has(line.exerciseId)) return false;
    seen.add(line.exerciseId);
    return true;
  });
}
