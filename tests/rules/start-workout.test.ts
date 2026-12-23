import { createMcpHandler } from "@modelcontextprotocol/server";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { afterAll, expect, it, vi } from "vitest";

import { createBuiltDailyServer } from "@/mcp/create-server";

const uid = "start-" + crypto.randomUUID();
const projectId = "demo-built-daily";
if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080") {
  throw new Error("Run with npm run test:rules on the local emulator.");
}
const app = initializeApp({ projectId });
const db = getFirestore(app);
afterAll(async () => {
  await deleteApp(app);
});
vi.mock("@/lib/firebase-admin", () => ({ getAdminFirestore: () => db }));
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

const user = db.collection("users").doc(uid);
const sessions = user.collection("sessions");
const planner = user.collection("scheduledWorkouts");
const date = "2030-01-09";
const schedule = (label: string) =>
  call("schedule_workout", {
    idempotencyKey: label,
    date,
    label,
    planId: "starter-lower",
  });
const start = (entryId: string) => call("start_scheduled_workout", { entryId });

it("starts once, retains planner and template links, and waits for explicit completion", async () => {
  const planned = await schedule("Legs");
  const other = await schedule("Tomorrow");
  const [active, retry] = await Promise.all([
    start(planned.id),
    start(planned.id),
  ]);
  expect(retry.id).toBe(active.id);
  expect(active).toMatchObject({
    status: "in_progress",
    workoutDate: date,
    planId: "starter-lower",
    title: "Legs",
    scheduledWorkoutId: planned.id,
    setCount: 0,
    endedAt: null,
  });
  expect(active.lines.map((l: { exerciseId: string }) => l.exerciseId)).toEqual(
    planned.exercises.map((e: { exerciseId: string }) => e.exerciseId),
  );
  expect((await sessions.get()).size).toBe(1);
  expect((await planner.doc(planned.id).get()).data()).toMatchObject({
    dateKey: date,
    status: "planned",
    sessionId: null,
    startedSessionId: active.id,
  });
  await expect(start(other.id)).rejects.toThrow(/already active/);
  await expect(
    call("create_workout_session", { status: "in_progress" }),
  ).rejects.toThrow(/already active/);
  const finished = await call("update_workout_session", {
    sessionId: active.id,
    status: "completed",
  });
  expect(finished.status).toBe("completed");
  expect((await planner.doc(planned.id).get()).data()).toMatchObject({
    status: "completed",
    sessionId: active.id,
  });
  await expect(start(planned.id)).rejects.toThrow();
  await expect(start("missing")).rejects.toThrow();
  await expect(start("bad/path/id")).rejects.toThrow();
  expect((await sessions.get()).size).toBe(1);
  const next = await start(other.id);
  await expect(
    call("update_workout_session", {
      sessionId: active.id,
      status: "in_progress",
    }),
  ).rejects.toThrow(/already active/);
  await call("update_workout_session", {
    sessionId: next.id,
    status: "completed",
  });
}, 30000);

it("serializes different starts and leaves existing duplicates and logged work alone", async () => {
  const a = await schedule("A");
  const b = await schedule("B");
  const result = await Promise.allSettled([start(a.id), start(b.id)]);
  expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  const query = sessions.where("status", "==", "in_progress");
  expect((await query.get()).size).toBe(1);
  await sessions.doc("legacy").set({
    title: "Old",
    status: "in_progress",
    lines: [{ exerciseId: "bench", sets: [{ reps: 12 }] }],
  });
  const before = (await query.get()).docs.map((doc) => doc.data());
  await expect(start(a.id)).rejects.toThrow(/Multiple workouts/);
  expect((await query.get()).docs.map((doc) => doc.data())).toEqual(before);
}, 30000);
