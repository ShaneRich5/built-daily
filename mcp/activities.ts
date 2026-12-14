/**
 * Activities (walks, bike rides, tennis, …) for the MCP server: list, read,
 * log and edit `users/{uid}/activities`. Validation is the app's own
 * (`buildActivityDoc`); only the Firestore writes differ, because the Admin
 * SDK needs its own Timestamp.
 */
import { Timestamp } from "firebase-admin/firestore";
import {
  ACTIVITY_CATALOG,
  activityTypeName,
  getActivityTypeById,
} from "@/lib/activity-catalog";
import {
  buildActivityDoc,
  firestoreToActivityDoc,
} from "@/lib/activity-mapper";
import type { ActivityDoc, LogActivityInput } from "@/lib/activity-types";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { syncWorkoutSignalsForUser } from "@/lib/workout-signals-admin";

/** Types the app offers for new logs (retired ones stay readable). */
export const LOGGABLE_ACTIVITY_TYPE_IDS = ACTIVITY_CATALOG.filter(
  (type) => !type.retired,
).map((type) => type.id) as [string, ...string[]];

export const DISTANCE_ACTIVITY_TYPE_IDS = ACTIVITY_CATALOG.filter(
  (type) => !type.retired && type.supportsDistance,
).map((type) => type.id);

export type ActivityJson = {
  id: string;
  activityTypeId: string;
  activityTypeName: string;
  activityDate: string;
  activityTime: string | null;
  durationMin: number | null;
  distanceMiles: number | null;
  locationName: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
};

export function activityToJson(id: string, doc: ActivityDoc): ActivityJson {
  return {
    id,
    activityTypeId: doc.activityTypeId,
    activityTypeName: activityTypeName(doc.activityTypeId),
    activityDate: doc.activityDate,
    activityTime: doc.activityTime,
    durationMin: doc.durationMin,
    distanceMiles: doc.distanceMiles,
    locationName: doc.locationName,
    notes: doc.notes,
    createdAt: doc.createdAt.toISOString(),
    updatedAt: doc.updatedAt.toISOString(),
  };
}

function activityDocToAdmin(doc: ActivityDoc): Record<string, unknown> {
  return {
    activityTypeId: doc.activityTypeId,
    activityDate: doc.activityDate,
    activityTime: doc.activityTime,
    durationMin: doc.durationMin,
    distanceMiles: doc.distanceMiles,
    locationName: doc.locationName,
    notes: doc.notes,
    visibility: doc.visibility,
    source: doc.source,
    startedAt: doc.startedAt ? Timestamp.fromDate(doc.startedAt) : null,
    endedAt: doc.endedAt ? Timestamp.fromDate(doc.endedAt) : null,
    createdAt: Timestamp.fromDate(doc.createdAt),
    updatedAt: Timestamp.fromDate(doc.updatedAt),
  };
}

function activitiesCollection(uid: string) {
  return getAdminFirestore()
    .collection("users")
    .doc(uid)
    .collection("activities");
}

/** Newest day first, then latest time, then latest logged (same as the app). */
function compareActivities(a: ActivityJson, b: ActivityJson): number {
  return (
    b.activityDate.localeCompare(a.activityDate) ||
    (b.activityTime ?? "").localeCompare(a.activityTime ?? "") ||
    b.createdAt.localeCompare(a.createdAt)
  );
}

export async function listActivities(
  uid: string,
  input: {
    from?: string;
    to?: string;
    activityTypeId?: string;
    limit?: number;
  },
): Promise<{ activities: ActivityJson[] }> {
  // Equality on type plus a range on date uses the existing
  // (activityTypeId, activityDate desc) index; without a type, date alone needs none.
  let query = activitiesCollection(uid).orderBy("activityDate", "desc");
  if (input.activityTypeId) {
    query = query.where("activityTypeId", "==", input.activityTypeId);
  }
  if (input.from) query = query.where("activityDate", ">=", input.from);
  if (input.to) query = query.where("activityDate", "<=", input.to);
  const snap = await query.limit(input.limit ?? 20).get();

  const activities: ActivityJson[] = [];
  for (const doc of snap.docs) {
    const activity = firestoreToActivityDoc(
      doc.data() as Record<string, unknown>,
    );
    if (activity) activities.push(activityToJson(doc.id, activity));
  }
  return { activities: activities.sort(compareActivities) };
}

export async function getActivityById(
  uid: string,
  activityId: string,
): Promise<ActivityJson | null> {
  const snap = await activitiesCollection(uid).doc(activityId).get();
  if (!snap.exists) return null;
  const activity = firestoreToActivityDoc(
    snap.data() as Record<string, unknown>,
  );
  return activity ? activityToJson(snap.id, activity) : null;
}

export type ActivityWriteResult =
  { ok: true; activity: ActivityJson } | { ok: false; error: string };

/** Errors `buildActivityDoc` would otherwise fix silently, worded for the caller. */
function checkActivityInput(input: LogActivityInput): string | null {
  const type = getActivityTypeById(input.activityTypeId);
  if (!type) return `Unknown activityTypeId: ${input.activityTypeId}`;
  if (input.distanceMiles != null && !type.supportsDistance) {
    return `${type.name} doesn't take a distance. Leave distanceMiles out.`;
  }
  return null;
}

/** Best-effort, like the app: a logged activity counts as showing up. */
async function syncSignals(uid: string): Promise<void> {
  try {
    await syncWorkoutSignalsForUser(uid);
  } catch {
    /* the activity itself is saved */
  }
}

export async function logActivity(
  uid: string,
  input: LogActivityInput,
): Promise<ActivityWriteResult> {
  const problem = checkActivityInput(input);
  if (problem) return { ok: false, error: problem };
  const doc = buildActivityDoc(input);
  if (!doc) return { ok: false, error: "Invalid activity." };

  const ref = await activitiesCollection(uid).add(activityDocToAdmin(doc));
  await syncSignals(uid);
  return { ok: true, activity: activityToJson(ref.id, doc) };
}

/** Fields to change; `null` clears an optional field, omitted keeps it. */
export type UpdateActivityInput = Partial<LogActivityInput>;

export async function updateActivity(
  uid: string,
  activityId: string,
  input: UpdateActivityInput,
): Promise<ActivityWriteResult> {
  const ref = activitiesCollection(uid).doc(activityId);
  const snap = await ref.get();
  const existing = snap.exists
    ? firestoreToActivityDoc(snap.data() as Record<string, unknown>)
    : null;
  if (!existing) {
    return { ok: false, error: `Activity not found: ${activityId}` };
  }

  const merged: LogActivityInput = {
    activityTypeId: input.activityTypeId ?? existing.activityTypeId,
    activityDate: input.activityDate ?? existing.activityDate,
    activityTime:
      input.activityTime !== undefined
        ? input.activityTime
        : existing.activityTime,
    durationMin:
      input.durationMin !== undefined
        ? input.durationMin
        : existing.durationMin,
    // A new type without distance drops the old distance, as the app's form does.
    distanceMiles:
      input.distanceMiles !== undefined
        ? input.distanceMiles
        : getActivityTypeById(input.activityTypeId ?? existing.activityTypeId)
              ?.supportsDistance
          ? existing.distanceMiles
          : null,
    locationName:
      input.locationName !== undefined
        ? input.locationName
        : existing.locationName,
    notes: input.notes !== undefined ? input.notes : existing.notes,
  };
  const problem = checkActivityInput(merged);
  if (problem) return { ok: false, error: problem };
  const next = buildActivityDoc(merged);
  if (!next) return { ok: false, error: "Invalid activity." };

  const saved: ActivityDoc = {
    ...next,
    visibility: existing.visibility,
    source: existing.source,
    startedAt: existing.startedAt,
    endedAt: existing.endedAt,
    createdAt: existing.createdAt,
    updatedAt: new Date(),
  };
  await ref.set(activityDocToAdmin(saved));
  await syncSignals(uid);
  return { ok: true, activity: activityToJson(activityId, saved) };
}

export type DeleteActivityResult =
  { ok: true; deleted: ActivityJson } | { ok: false; error: string };

/** Deletes one activity and returns what it held, so it can be logged again. */
export async function deleteActivity(
  uid: string,
  activityId: string,
): Promise<DeleteActivityResult> {
  const deleted = await getActivityById(uid, activityId);
  if (!deleted) {
    return { ok: false, error: `Activity not found: ${activityId}` };
  }
  await activitiesCollection(uid).doc(activityId).delete();
  await syncSignals(uid);
  return { ok: true, deleted };
}
