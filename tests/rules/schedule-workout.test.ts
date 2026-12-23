import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { afterAll, expect, it, vi } from "vitest";
import { subscribeScheduledWorkoutsInRange } from "@/lib/planner-repository";
import { computeWorkoutSignals } from "@/lib/workout-signals";
import { createBuiltDailyServer } from "@/mcp/create-server";

const uid = "planner-" + crypto.randomUUID();
const projectId = "demo-built-daily";
if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080") {
  throw new Error("Run with npm run test:rules on the local emulator.");
}
const app = initializeApp({ projectId });
const db = getFirestore(app);
const env = await initializeTestEnvironment({ projectId });
const client = env.authenticatedContext(uid).firestore();
afterAll(async () => {
  await env.cleanup();
  await deleteApp(app);
});
vi.mock("@/lib/firebase-admin", () => ({ getAdminFirestore: () => db }));
vi.mock("@/lib/firebase", () => ({
  getFirebaseAuth: () => ({ currentUser: { uid } }),
  getFirestoreDb: () => client,
}));

const handler = createMcpHandler(() => createBuiltDailyServer(uid));
async function call(name: string, args: object = {}) {
  const response = await handler.fetch(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-11-25",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "tools/call",
        params: { name, arguments: args },
      }),
    }),
  );
  const body = await response.text();
  const { result, error } = JSON.parse(
    body.startsWith("{")
      ? body
      : body
          .split("\n")
          .find((line) => line.startsWith("data: "))!
          .slice(6),
  );
  if (error || result.isError)
    throw new Error(error?.message ?? result.content[0].text);
  return JSON.parse(result.content[0].text);
}

it("schedules once through MCP and appears in the owner planner without affecting activity", async () => {
  const user = db.collection("users").doc(uid);
  const sessions = user.collection("sessions");
  const today = "2030-01-08";
  const date = "2030-01-09";
  const now = new Date(today + "T12:00:00Z");
  for (const status of ["completed", "in_progress"]) {
    await sessions.doc(status).set({
      title: status,
      status,
      workoutDate: today,
      startedAt: now,
      endedAt: status === "completed" ? now : null,
    });
  }
  async function activity() {
    const rows = (await sessions.get()).docs.map((doc) => doc.data());
    return {
      active: (await call("list_recent_sessions", { status: "in_progress" }))
        .sessions,
      history: (await call("list_recent_sessions", { status: "completed" }))
        .sessions,
      rows,
      signals: computeWorkoutSignals(
        rows.map((r) => ({
          status: r.status,
          workoutDate: r.workoutDate,
          startedAt: r.startedAt.toDate(),
          endedAt: r.endedAt?.toDate() ?? null,
        })),
        [],
        today,
      ),
    };
  }
  const before = await activity();
  expect(before.active).toHaveLength(1);
  expect(before.history).toHaveLength(1);
  expect(before.signals).toMatchObject({
    currentStreak: 1,
    workoutsThisWeek: 1,
  });
  const input = {
    date,
    idempotencyKey: "legs",
    label: "Legs",
    exerciseIds: ["squat", "lunge"],
  };
  const template = {
    date,
    label: "Lower",
    idempotencyKey: "template",
    planId: "private",
  };
  const plan = {
    name: "Lower",
    source: "custom",
    createdAt: now,
    updatedAt: now,
    lines: [
      {
        lineId: "a",
        exerciseId: "squat",
        nameSnapshot: "Squat",
        metric: "weight_reps",
      },
    ],
  };
  await db.doc(`users/${uid}-other/plans/private`).set(plan);
  for (const bad of [
    { ...input, date: "2030-02-29" },
    { ...input, time: "25:00" },
    { ...input, date: "2030-01-09T12:00:00Z" },
    { ...input, planId: "starter-lower" },
    { ...input, exerciseIds: [] },
    { ...input, status: "completed" },
    { ...input, exerciseIds: ["unknown"] },
    template,
    { ...template, planId: "a/b/c" },
  ]) {
    await expect(call("schedule_workout", bad)).rejects.toThrow();
  }
  const schedule = () => call("schedule_workout", input);
  const [entry, retry] = await Promise.all([schedule(), schedule()]);
  expect(entry).toMatchObject({
    date,
    status: "planned",
    sessionId: null,
    label: "Legs",
  });
  expect(retry).toEqual(entry);
  await expect(
    call("schedule_workout", { ...input, label: "Other" }),
  ).rejects.toThrow();
  expect(
    await call("list_scheduled_workouts", { from: date, to: date }),
  ).toEqual({ scheduled: [entry] });
  const rows = await new Promise((resolve) => {
    const stop = subscribeScheduledWorkoutsInRange(date, date, (entries) => {
      stop();
      resolve(entries);
    });
  });
  expect(rows).toMatchObject([
    {
      id: entry.id,
      dateKey: date,
      exerciseIds: input.exerciseIds,
      status: "planned",
      sessionId: null,
    },
  ]);
  await user.collection("plans").doc("private").set(plan);
  expect(await call("schedule_workout", template)).toMatchObject({
    planId: "private",
    exercises: [{ exerciseId: "squat" }],
  });
  await user.collection("scheduledWorkouts").doc(entry.id).delete();
  await expect(schedule()).rejects.toThrow(/no longer exists/);
  expect((await user.collection("scheduledWorkouts").get()).size).toBe(1);
  expect(await activity()).toEqual(before);
});
