import { getAdminFirestore } from "@/lib/firebase-admin";
import { resolvePlannerExercises, scheduledWorkoutToJson } from "./planner";

type Entry = { entryId: string; revision: string };
type Edit = {
  cancel?: never;
  date?: string;
  label?: string;
  exerciseIds?: string[];
  planId?: string;
};

export async function changeScheduledWorkout(
  uid: string,
  input: Entry & ({ cancel: true } | Edit),
) {
  const db = getAdminFirestore();
  const ref = db
    .collection("users")
    .doc(uid)
    .collection("scheduledWorkouts")
    .doc(input.entryId);
  return db.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    const data = snapshot.data();
    const { cancel } = input;
    if (!data) {
      if (cancel) return { id: ref.id, result: "already_absent" };
      throw new Error("Planned workout not found.");
    }
    if (
      (data.status !== undefined && data.status !== "planned") ||
      data.startedSessionId != null ||
      data.sessionId != null ||
      data.sharedPlanId != null ||
      data.groupId != null
    ) {
      throw new Error(
        "Only personal, unstarted planned workouts can be changed.",
      );
    }
    const row = scheduledWorkoutToJson(ref.id, data);
    if (!row || !row.exercises.length)
      throw new Error("Expected a workout, not a reminder.");
    if (row.revision !== input.revision)
      throw new Error(
        "Entry changed. Check list_scheduled_workouts again before continuing.",
      );

    // A replacement or deletion could lose the day's own sets and notes:
    // unfinished work carried over, or edits made in the app.
    if (
      data.carriedLines?.length &&
      (cancel || "exerciseIds" in input || "planId" in input)
    ) {
      throw new Error(
        "This workout has its own sets and notes, so only its date or label can change here. Edit or remove it in the app's planner.",
      );
    }
    if (cancel) {
      tx.delete(ref);
      return { id: ref.id, result: "cancelled" };
    }
    const patch: Record<string, unknown> = {};
    if (input.date !== undefined) patch.dateKey = input.date;
    if (input.label !== undefined) patch.label = input.label;
    if (input.exerciseIds || input.planId) {
      patch.exerciseIds = await resolvePlannerExercises(uid, tx, input);
      patch.planId = input.planId ?? null;
    }
    if (!Object.keys(patch).length)
      throw new Error("Supply a date, label, exerciseIds or planId.");
    tx.update(ref, patch);
    return scheduledWorkoutToJson(ref.id, { ...data, ...patch });
  });
}
