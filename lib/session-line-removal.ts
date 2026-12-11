/** Removing several exercises from a saved workout at once. */
import { isSetLogDone, setLogHasValues } from "@/lib/workout-session-mapper";
import type { SessionLine, WorkoutSessionDoc } from "@/lib/workout-types";

/** Nothing logged: no set checked off and no values typed in. */
export function sessionLineIsNotStarted(line: SessionLine): boolean {
  return !line.sets.some((set) => isSetLogDone(set) || setLogHasValues(set));
}

/**
 * The workout without the given lines. Their notes go with them, and the
 * counts and preview names are recomputed so History shows the new totals.
 */
export function removeLinesFromSession(
  session: WorkoutSessionDoc,
  lineIds: readonly string[],
): WorkoutSessionDoc {
  const removed = new Set(lineIds);
  const lines = session.lines.filter((line) => !removed.has(line.lineId));

  const notes = Object.entries(session.exerciseNotesByLineId ?? {}).filter(
    ([lineId]) => !removed.has(lineId),
  );

  return {
    ...session,
    lines,
    exerciseNotesByLineId: notes.length > 0 ? Object.fromEntries(notes) : null,
    exerciseCount: lines.length,
    setCount: lines.reduce((total, line) => total + line.sets.length, 0),
    previewExerciseNames: lines.slice(0, 3).map((line) => line.nameSnapshot),
  };
}
