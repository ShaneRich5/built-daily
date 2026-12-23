import {
  FieldValue,
  type DocumentReference,
  type Transaction,
} from "firebase-admin/firestore";
import * as z from "zod/v4";
import { canonicalExerciseId } from "@/lib/exercise-catalog";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { firestoreToWorkoutPlanDoc, parsePlanLines } from "@/lib/plan-mapper";
import { NOTE_LIMITS } from "@/lib/workout-types";
import { starterPlanToJson } from "./planner";
import { buildSessionLines, deriveSessionCounts } from "./session-writer";

export const documentId = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[^/]+$/);

/**
 * Serialize all MCP starts, including ad hoc creation and reopening. Two
 * transactions can otherwise both see an empty query. The guard is only a
 * contention point. The live query decides whether a start is allowed.
 * Call after all other reads.
 */
export async function guardWorkoutStart(
  tx: Transaction,
  user: DocumentReference,
  retryId?: string,
) {
  const guard = user.collection("mcpGuards").doc("workoutStart");
  await tx.get(guard);
  const active = await tx.get(
    user.collection("sessions").where("status", "==", "in_progress").limit(2),
  );
  if (active.size > 1) {
    throw new Error(
      "Multiple workouts are active. Review list_recent_sessions with status in_progress and ask which to resume. No workouts changed.",
    );
  }
  if (active.size === 1) {
    if (active.docs[0].id === retryId) return;
    throw new Error(
      `Workout ${active.docs[0].id} is already active. Use get_session to review it and ask whether to resume. No workouts changed.`,
    );
  }
  if (retryId)
    throw new Error(
      "This entry was already started. Check its linked session before proceeding.",
    );
  tx.set(guard, { updatedAt: FieldValue.serverTimestamp() });
}

const entrySchema = z.object({
  dateKey: z.iso.date(),
  label: z.string().trim().min(1).max(NOTE_LIMITS.title),
  exerciseIds: z.array(z.string().min(1)).min(1).max(40),
  planId: documentId.nullish(),
  status: z.literal("planned").optional(),
  sessionId: z.null().optional(),
  startedSessionId: documentId.nullish(),
});

export async function startScheduledWorkout(uid: string, entryId: string) {
  const db = getAdminFirestore();
  const user = db.collection("users").doc(uid);
  const entry = user
    .collection("scheduledWorkouts")
    .doc(documentId.parse(entryId));
  const session = user.collection("sessions").doc();
  return db.runTransaction(async (tx) => {
    const snapshot = await tx.get(entry);
    const parsed = entrySchema.safeParse(snapshot.data());
    if (!parsed.success)
      throw new Error(
        "Choose a dated, planned workout with exercises from list_scheduled_workouts.",
      );
    const { startedSessionId, planId, dateKey, label, exerciseIds } =
      parsed.data;
    if (startedSessionId) {
      await guardWorkoutStart(tx, user, startedSessionId);
      return startedSessionId;
    }

    const carried = parsePlanLines(snapshot.get("carriedLines"));
    let defaults = carried;
    if (planId && !starterPlanToJson(planId)) {
      const plan = await tx.get(user.collection("plans").doc(planId));
      const template = plan.exists && firestoreToWorkoutPlanDoc(plan.data()!);
      if (!template)
        throw new Error(
          "Saved template is missing. Review the planned workout before starting.",
        );
      defaults = [...carried, ...template.lines];
    }
    // Keep the scheduled order. Carried work overrides template defaults.
    const matching = exerciseIds.map((id) =>
      defaults.find(
        (line) =>
          canonicalExerciseId(line.exerciseId) === canonicalExerciseId(id),
      ),
    );
    const content = buildSessionLines(
      exerciseIds.map((exerciseId, i) => ({
        exerciseId,
        note: matching[i]?.notes ?? undefined,
        section: matching[i]?.section,
      })),
    );
    if (content.unknownExerciseIds.length)
      throw new Error(
        "Some exercises are outside the catalog. Open this workout in the app.",
      );
    content.lines.forEach((line, i) => {
      const alternates = matching[i]?.alternates;
      if (alternates?.length) line.alternates = alternates;
    });

    await guardWorkoutStart(tx, user);
    tx.create(session, {
      scheduledWorkoutId: entry.id,
      status: "in_progress",
      title: label,
      planId: planId ?? null,
      workoutDate: dateKey,
      workoutTime: null,
      startedAt: FieldValue.serverTimestamp(),
      endedAt: null,
      activeDurationSec: null,
      workoutNote: null,
      lines: content.lines,
      exerciseNotesByLineId: content.exerciseNotesByLineId,
      ...deriveSessionCounts(content.lines),
    });
    tx.update(entry, {
      status: "planned",
      sessionId: null,
      startedSessionId: session.id,
    });
    return session.id;
  });
}
