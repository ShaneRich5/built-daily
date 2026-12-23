import { createMcpHandler } from "@modelcontextprotocol/server";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { afterAll, expect, it, vi } from "vitest";
import { createBuiltDailyServer } from "@/mcp/create-server";

if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8080") {
  throw new Error("Run with npm run test:rules on the local emulator.");
}
const uid = "lookup-" + crypto.randomUUID();
const app = initializeApp({ projectId: "demo-built-daily" }, uid);
const db = getFirestore(app);
vi.mock("@/lib/firebase-admin", () => ({ getAdminFirestore: () => db }));
afterAll(() => deleteApp(app));

const handler = createMcpHandler(() => createBuiltDailyServer(uid));
async function lookup(args: object) {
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
        params: { name: "list_workouts_by_date", arguments: args },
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

it("looks up saved sessions and upcoming plans on the requested days", async () => {
  const user = db.collection("users").doc(uid);
  const sessions = user.collection("sessions");
  const plans = user.collection("scheduledWorkouts");
  const from = "2030-01-05";
  const to = "2030-01-06";
  const exerciseNames = [
    "Squat",
    "Leg press",
    "Lunge",
    "Custom raise",
    "Step up",
    "Calf raise",
  ];
  const completed = {
    title: "Legs",
    status: "completed",
    workoutDate: from,
    startedAt: new Date(to + "T00:01:00Z"),
    lines: exerciseNames.map((nameSnapshot) => ({ nameSnapshot })),
    previewExerciseNames: exerciseNames.slice(0, 3),
  };
  const plan = { label: "Upper", dateKey: to, exerciseIds: ["bench"] };
  await Promise.all([
    sessions.doc("done").set(completed),
    sessions.doc("active").set({
      title: "Core",
      status: "in_progress",
      workoutDate: null,
      startedAt: new Date(from + "T23:59:59.999Z"),
      lines: [],
    }),
    db.doc(`users/${uid}-other/sessions/other`).set(completed),
    plans.doc("planned").set(plan),
    plans
      .doc("started")
      .set({ ...plan, dateKey: from, startedSessionId: "active" }),
    plans
      .doc("linked")
      .set({ ...plan, dateKey: from, status: "completed", sessionId: "done" }),
    plans.doc("skip").set({ ...plan, status: "skipped" }),
  ]);
  expect(await lookup({ from, status: "completed" })).toMatchObject({
    count: 1,
    truncated: false,
    workouts: [
      {
        id: "done",
        title: "Legs",
        date: from,
        status: "completed",
        exerciseNames,
      },
    ],
  });
  expect(await lookup({ from, status: "in_progress" })).toMatchObject({
    count: 1,
    workouts: [
      { id: "active", title: "Core", date: from, status: "in_progress" },
    ],
  });
  expect(await lookup({ from: to, status: "completed" })).toMatchObject({
    count: 0,
    truncated: false,
    workouts: [],
  });
  expect(await lookup({ from, to, status: "planned" })).toMatchObject({
    count: 1,
    workouts: [
      {
        id: "planned",
        title: "Upper",
        date: to,
        status: "planned",
        exerciseNames: ["Barbell bench press"],
      },
    ],
  });
  expect(await lookup({ from, to })).toMatchObject({
    count: 3,
    truncated: false,
  });
  expect(await lookup({ from, to, limit: 1 })).toMatchObject({
    count: 1,
    truncated: true,
    workouts: [{ id: "planned" }],
  });
});

it("rejects invalid dates, reversed ranges, and unsupported status values", async () => {
  const from = "2030-01-05";
  await expect(lookup({ from: "2030-02-29" })).rejects.toThrow();
  await expect(lookup({ from, to: "2030-01-01" })).rejects.toThrow();
  await expect(lookup({ from, status: "discarded" })).rejects.toThrow();
});

it("flags an incomplete scan even if no visible rows match the filter", async () => {
  const from = "2031-02-04";
  const sessions = db.collection("users").doc(uid).collection("sessions");
  const batch = db.batch();
  for (let i = 0; i < 201; i++) {
    batch.set(sessions.doc(), {
      status: "completed",
      title: "Walk",
      workoutDate: from,
    });
  }
  await batch.commit();
  expect(await lookup({ from, status: "in_progress" })).toMatchObject({
    workouts: [],
    truncated: true,
    scanLimitReached: true,
  });
});
