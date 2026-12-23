import { hashSecret } from "./crypto";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { newScheduledWorkoutFields } from "@/lib/new-scheduled-workout";
import {
  canonicalExerciseId,
  getCatalogExerciseById,
} from "@/lib/exercise-catalog";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { firestoreToWorkoutPlanDoc } from "@/lib/plan-mapper";
import type { ScheduledWorkoutStatus } from "@/lib/planner-types";
import { STARTER_TEMPLATE_DEFINITIONS } from "@/lib/starter-templates";
import type { WorkoutPlanDoc } from "@/lib/workout-types";

type ExerciseRef = { exerciseId: string; name: string | null };

export type ScheduledWorkoutJson = {
  id: string;
  revision: string;
  /** Null for Unscheduled (no day yet). */
  date: string | null;
  label: string;
  status: ScheduledWorkoutStatus;
  planId: string | null;
  sessionId: string | null;
  startedSessionId?: string;
  exercises: ExerciseRef[];
};

function exerciseRef(id: string): ExerciseRef {
  const exerciseId = canonicalExerciseId(id);
  return {
    exerciseId,
    name: getCatalogExerciseById(exerciseId)?.name ?? null,
  };
}

/** Docs from before `status` existed read as planned, the same as in the app. */
export function scheduledWorkoutToJson(
  id: string,
  data: Record<string, unknown>,
): ScheduledWorkoutJson | null {
  if (typeof data.label !== "string" || !data.label) return null;
  const status: ScheduledWorkoutStatus =
    data.status === "completed" || data.status === "skipped"
      ? data.status
      : "planned";
  return {
    id,
    // Same token on create and read, independent of server timestamps.
    revision: hashSecret(
      JSON.stringify([
        id,
        data.dateKey,
        data.label,
        data.planId,
        data.exerciseIds,
        status,
        data.carriedLines,
      ]),
    ),
    date: typeof data.dateKey === "string" ? data.dateKey : null,
    label: data.label,
    status,
    planId: typeof data.planId === "string" && data.planId ? data.planId : null,
    sessionId:
      status === "completed" && typeof data.sessionId === "string"
        ? data.sessionId
        : null,
    ...(typeof data.startedSessionId === "string"
      ? { startedSessionId: data.startedSessionId }
      : {}),
    exercises: Array.isArray(data.exerciseIds)
      ? data.exerciseIds
          .filter((x): x is string => typeof x === "string")
          .map(exerciseRef)
      : [],
  };
}

export async function listScheduledWorkouts(
  uid: string,
  input: {
    from: string;
    to: string;
    status?: ScheduledWorkoutStatus;
    includeUnscheduled?: boolean;
  },
): Promise<{
  scheduled: ScheduledWorkoutJson[];
  unscheduled?: ScheduledWorkoutJson[];
}> {
  const col = getAdminFirestore()
    .collection("users")
    .doc(uid)
    .collection("scheduledWorkouts");
  const [dated, undated] = await Promise.all([
    col
      .where("dateKey", ">=", input.from)
      .where("dateKey", "<=", input.to)
      .orderBy("dateKey")
      .get(),
    input.includeUnscheduled ? col.where("dateKey", "==", null).get() : null,
  ]);
  const parse = (docs: typeof dated.docs) =>
    docs
      .map((doc) => scheduledWorkoutToJson(doc.id, doc.data()))
      .filter((row): row is ScheduledWorkoutJson => row !== null)
      .filter((row) => !input.status || row.status === input.status);
  return {
    scheduled: parse(dated.docs),
    ...(undated ? { unscheduled: parse(undated.docs) } : {}),
  };
}

export function planToJson(id: string, plan: WorkoutPlanDoc) {
  return {
    id,
    name: plan.name,
    exercises: plan.lines.map((line) => ({
      exerciseId: line.exerciseId,
      name: line.nameSnapshot,
      metric: line.metric,
      section: line.section ?? "plan",
      targetSets: line.targetSets ?? null,
      note: line.notes ?? null,
      alternates: (line.alternates ?? []).map((alt) => ({
        exerciseId: alt.exerciseId,
        name: alt.nameSnapshot,
      })),
    })),
  };
}

export async function listPlans(uid: string) {
  const snap = await getAdminFirestore()
    .collection("users")
    .doc(uid)
    .collection("plans")
    .orderBy("updatedAt", "desc")
    .get();
  const plans = [];
  for (const doc of snap.docs) {
    const plan = firestoreToWorkoutPlanDoc(doc.data());
    if (!plan) continue;
    plans.push({
      id: doc.id,
      name: plan.name,
      exerciseNames: plan.lines.map((line) => line.nameSnapshot),
    });
  }
  return { plans };
}

/** A starter (`starter-*`) isn't in Firestore; sessions and planned days can still point at one. */
export function starterPlanToJson(planId: string) {
  const starter = STARTER_TEMPLATE_DEFINITIONS.find(
    (item) => item.id === planId,
  );
  if (!starter) return null;
  return {
    id: starter.id,
    name: starter.name,
    exercises: starter.exerciseIds.map((id) => ({
      ...exerciseRef(id),
      metric: getCatalogExerciseById(id)?.metric ?? null,
      section: "plan",
      targetSets: null,
      note: null,
      alternates: [],
    })),
  };
}

export async function getPlan(uid: string, planId: string, tx?: Transaction) {
  const starter = starterPlanToJson(planId);
  if (starter) return starter;
  const ref = getAdminFirestore()
    .collection("users")
    .doc(uid)
    .collection("plans")
    .doc(planId);
  const snap = await (tx ? tx.get(ref) : ref.get());
  const plan = snap.exists ? firestoreToWorkoutPlanDoc(snap.data()!) : null;
  return plan ? planToJson(snap.id, plan) : null;
}

export async function resolvePlannerExercises(
  uid: string,
  tx: Transaction,
  { planId, exerciseIds }: { planId?: string; exerciseIds?: string[] },
) {
  if (Boolean(planId) === Boolean(exerciseIds)) {
    throw new Error("Supply exactly one of planId or exerciseIds.");
  }
  let ids = exerciseIds;
  if (planId) {
    const plan = await getPlan(uid, planId, tx);
    if (!plan) throw new Error("Plan not found.");
    ids = plan.exercises.map((ex) => ex.exerciseId);
  }
  if (
    !ids?.length ||
    ids.length > 40 ||
    ids.some((id) => !getCatalogExerciseById(id))
  ) {
    throw new Error("Use 1–40 recognized catalog exercises.");
  }
  return [...new Set(ids.map(canonicalExerciseId))];
}

export async function scheduleWorkout(
  uid: string,
  input: {
    idempotencyKey: string;
    date: string;
    label: string;
    exerciseIds?: string[];
    planId?: string;
  },
) {
  const { idempotencyKey, date, label, exerciseIds, planId } = input;
  const db = getAdminFirestore();
  const user = db.collection("users").doc(uid);
  const planner = user.collection("scheduledWorkouts");
  // Keep the receipt after planner edits/deletion so a late retry can't undo them.
  const receipt = user
    .collection("mcpScheduleRequests")
    .doc(hashSecret(idempotencyKey));
  const request = hashSecret(
    JSON.stringify([date, label, planId, exerciseIds]),
  );
  return db.runTransaction(async (tx) => {
    const prior = await tx.get(receipt);
    if (prior.exists) {
      if (prior.get("request") !== request)
        throw new Error("Key already used with different input.");
      const current = await tx.get(planner.doc(prior.get("entryId")));
      const row =
        current.exists && scheduledWorkoutToJson(current.id, current.data()!);
      if (!row) throw new Error("Previously scheduled entry no longer exists.");
      return row;
    }
    const ids = await resolvePlannerExercises(uid, tx, input);
    const fields = newScheduledWorkoutFields({
      dateKey: date,
      label,
      planId: planId ?? null,
      exerciseIds: ids,
    });
    if (!fields) throw new Error("Invalid planner entry.");
    const entry = planner.doc();
    tx.create(entry, { ...fields, createdAt: FieldValue.serverTimestamp() });
    tx.create(receipt, { request, entryId: entry.id });
    return scheduledWorkoutToJson(entry.id, fields);
  });
}
