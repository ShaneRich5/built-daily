import { canonicalExerciseId } from "@/lib/exercise-catalog";
import type { PlanLine } from "@/lib/workout-types";

const MAX_ENTRY_EXERCISES = 40;

type EntryWork = { exerciseIds: string[]; carriedLines: PlanLine[] };

/**
 * A planned workout with unfinished work added at the end. Exercises it
 * already has are skipped; null means there was nothing new to add.
 */
export function mergeCarriedLines(
  entry: EntryWork,
  lines: PlanLine[],
): EntryWork | null {
  const has = new Set(entry.exerciseIds.map(canonicalExerciseId));
  const added = lines
    .filter((line) => !has.has(canonicalExerciseId(line.exerciseId)))
    .slice(0, Math.max(0, MAX_ENTRY_EXERCISES - entry.exerciseIds.length));
  if (added.length === 0) return null;
  return {
    exerciseIds: [
      ...entry.exerciseIds,
      ...added.map((line) => line.exerciseId),
    ],
    carriedLines: [...entry.carriedLines, ...added],
  };
}
