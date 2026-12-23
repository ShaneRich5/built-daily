import { Timestamp } from "firebase-admin/firestore";
import { getAdminFirestore } from "@/lib/firebase-admin";
import { toIso } from "./firestore";
import { scheduledWorkoutToJson } from "./planner";

type WorkoutStatus = "completed" | "in_progress" | "planned";

type WorkoutMatch = {
  id: string;
  source: "session" | "planner";
  title: string;
  date: string;
  status: WorkoutStatus;
  exerciseNames: string[];
};

// Bound reads even if a day contains many records. Never report a partial
// search as proof that the user didn't work out.
const SCAN_LIMIT = 200;

export async function listWorkoutsByDate(
  uid: string,
  {
    from,
    to = from,
    status,
    limit = 20,
  }: {
    from: string;
    to?: string;
    status?: WorkoutStatus;
    limit?: number;
  },
) {
  if (to < from)
    throw new Error("The last day must be on or after the first day.");
  const user = getAdminFirestore().collection("users").doc(uid);
  const sessions = user.collection("sessions");
  const includeSessions = status !== "planned";
  // Use single-field indexes. Journal dates can be backdated independently
  // of startedAt. Only use the UTC start day for sessions without a journal day.
  const [journal, starts, plans] = await Promise.all([
    includeSessions
      ? sessions
          .where("workoutDate", ">=", from)
          .where("workoutDate", "<=", to)
          .orderBy("workoutDate", "desc")
          .limit(SCAN_LIMIT + 1)
          .get()
      : null,
    includeSessions
      ? sessions
          .where("startedAt", ">=", new Date(from))
          .where(
            "startedAt",
            "<=",
            new Timestamp(Date.parse(to) / 1000 + 86399, 999999999),
          )
          .orderBy("startedAt", "desc")
          .limit(SCAN_LIMIT + 1)
          .get()
      : null,
    !status || status === "planned"
      ? user
          .collection("scheduledWorkouts")
          .where("dateKey", ">=", from)
          .where("dateKey", "<=", to)
          .orderBy("dateKey", "desc")
          .limit(SCAN_LIMIT + 1)
          .get()
      : null,
  ]);
  const matches: WorkoutMatch[] = [];
  for (const snapshot of [journal, starts]) {
    for (const doc of snapshot?.docs ?? []) {
      const data = doc.data();
      if (snapshot === starts && data.workoutDate) continue;
      if (data.status !== "completed" && data.status !== "in_progress")
        continue;
      if (status && data.status !== status) continue;
      const date = data.workoutDate || toIso(data.startedAt)?.slice(0, 10);
      if (!date || typeof data.title !== "string") continue;
      const names = Array.isArray(data.lines)
        ? data.lines.map((line) => line?.nameSnapshot)
        : data.previewExerciseNames;
      matches.push({
        id: doc.id,
        source: "session",
        title: data.title,
        date,
        status: data.status,
        exerciseNames: Array.isArray(names)
          ? names.filter((name) => typeof name === "string")
          : [],
      });
    }
  }
  for (const doc of plans?.docs ?? []) {
    const data = doc.data();
    // Started entries stay linked to their real session until completion.
    if (data.startedSessionId) continue;
    const row = scheduledWorkoutToJson(doc.id, data);
    if (row?.status !== "planned" || !row.date) continue;
    matches.push({
      id: row.id,
      source: "planner",
      title: row.label,
      date: row.date,
      status: row.status,
      exerciseNames: row.exercises.map((ex) => ex.name ?? ex.exerciseId),
    });
  }
  matches.sort(
    (a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id),
  );
  const scanLimitReached = [journal, starts, plans].some(
    (snap) => snap && snap.size > SCAN_LIMIT,
  );
  const workouts = matches.slice(0, limit);
  return {
    from,
    to,
    status: status ?? "all",
    workouts,
    count: workouts.length,
    truncated: scanLimitReached || matches.length > limit,
    scanLimitReached,
  };
}
