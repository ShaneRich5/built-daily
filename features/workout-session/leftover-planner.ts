/** The finish sheet's planner access, backed by Firestore (`users/{uid}/scheduledWorkouts`). */
import { addDaysToDateKey } from "@/lib/calendar-views";
import {
  addCarriedLinesToEntry,
  listOpenPlannedWorkouts,
  saveCarriedEntry,
} from "@/lib/planner-repository";
import type { LeftoverPlanner } from "@/features/workout-session/leftovers";

const LOOKAHEAD_DAYS = 60;

export const firestoreLeftoverPlanner: LeftoverPlanner = {
  async listUpcoming(todayKey) {
    const entries = await listOpenPlannedWorkouts(
      addDaysToDateKey(todayKey, 1),
      addDaysToDateKey(todayKey, LOOKAHEAD_DAYS),
    );
    return entries.map((entry) => ({
      entryId: entry.id,
      label: entry.label,
      dateKey: entry.dateKey,
      planId: entry.planId,
      exerciseIds: entry.exerciseIds,
    }));
  },

  async save({ destination, nextLines, laterLines, label, startedAtMs }) {
    const writes: Promise<void>[] = [];
    if (nextLines.length > 0) {
      writes.push(
        destination.kind === "planned"
          ? addCarriedLinesToEntry(destination.day.entryId, nextLines)
          : saveCarriedEntry({
              id: `leftover-${startedAtMs}-day`,
              createdAtMs: startedAtMs,
              dateKey: destination.dateKey,
              label,
              lines: nextLines,
            }),
      );
    }
    if (laterLines.length > 0) {
      writes.push(
        saveCarriedEntry({
          id: `leftover-${startedAtMs}-later`,
          createdAtMs: startedAtMs,
          dateKey: null,
          label,
          lines: laterLines,
        }),
      );
    }
    // Let both finish before reporting a failure; a retry repeats them safely.
    const results = await Promise.allSettled(writes);
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
  },
};
