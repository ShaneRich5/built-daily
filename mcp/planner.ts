/** Read-only planner access: planned days and workout templates. */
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
  /** Null for Unscheduled (no day yet). */
  date: string | null;
  label: string;
  status: ScheduledWorkoutStatus;
  planId: string | null;
  sessionId: string | null;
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
    date: typeof data.dateKey === "string" ? data.dateKey : null,
    label: data.label,
    status,
    planId: typeof data.planId === "string" && data.planId ? data.planId : null,
    sessionId:
      status === "completed" && typeof data.sessionId === "string"
        ? data.sessionId
        : null,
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

export async function getPlan(uid: string, planId: string) {
  const starter = starterPlanToJson(planId);
  if (starter) return starter;
  const snap = await getAdminFirestore()
    .collection("users")
    .doc(uid)
    .collection("plans")
    .doc(planId)
    .get();
  const plan = snap.exists ? firestoreToWorkoutPlanDoc(snap.data()!) : null;
  return plan ? planToJson(snap.id, plan) : null;
}
