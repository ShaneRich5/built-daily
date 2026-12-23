// @vitest-environment node
import { createMcpHandler } from "@modelcontextprotocol/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SessionLine } from "@/lib/workout-types";
import { createBuiltDailyServer } from "./create-server";

vi.mock("@/lib/firebase-admin", () => ({
  getAdminFirestore: () => firestore,
}));
vi.mock("@/lib/workout-signals-admin", () => ({
  syncWorkoutSignalsForUser: vi.fn(),
}));

let saved: Record<string, unknown>;
const ref = {
  id: "session-1",
  get: async () => ({ id: ref.id, exists: true, data: () => saved }),
};
const update = vi.fn((_ref, fields: Record<string, unknown>) => {
  saved = { ...saved, ...fields };
});
const firestore = {
  collection: () => firestore,
  doc: (id?: string) => (!id || id === ref.id ? ref : firestore),
  where: () => ({ limit: () => ({ query: true }) }),
  add: async (fields: Record<string, unknown>) => {
    saved = fields;
    return ref;
  },
  runTransaction: async (
    run: (tx: {
      get: (target: { query?: boolean }) => unknown;
      update: typeof update;
      set: () => void;
      create: (target: unknown, fields: Record<string, unknown>) => void;
    }) => unknown,
  ) =>
    run({
      get: (target) => (target.query ? { size: 0 } : ref.get()),
      update,
      set: () => {},
      create: (_, fields) => {
        saved = fields;
      },
    }),
};

const handler = createMcpHandler(() => createBuiltDailyServer("test-user"));

type ToolReply = {
  isError?: boolean;
  content: { text: string }[];
};
type SessionReply = {
  id: string;
  title: string;
  exerciseCount: number;
  setCount: number;
  lines: SessionLine[];
  exerciseNotesByLineId: Record<string, string> | null;
};

async function request<T>(method: string, params?: object): Promise<T> {
  const response = await handler.fetch(
    new Request("http://localhost/api/mcp", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-11-25",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
  const body = await response.text();
  expect(response.ok, body).toBe(true);
  const payload = body.startsWith("{")
    ? body
    : body
        .split("\n")
        .find((line) => line.startsWith("data: "))
        ?.slice(6);
  const message = JSON.parse(payload ?? body);
  expect(message.error).toBeUndefined();
  return message.result as T;
}

const call = (name: string, args: object) =>
  request<ToolReply>("tools/call", { name, arguments: args });

async function session(name: string, args: object): Promise<SessionReply> {
  const response = await call(name, args);
  expect(response.isError, response.content[0].text).toBeFalsy();
  return JSON.parse(response.content[0].text) as SessionReply;
}

const bench = { exerciseId: "bench", sets: [{ weight: 135, reps: 8 }] };
const row = {
  exerciseId: "row",
  section: "maybe",
  note: "If time",
  sets: [{ weight: 95, reps: 10, done: false, note: "Target" }],
};

beforeEach(() => {
  saved = {};
  update.mockClear();
});

it("advertises scheduling as a retry-safe planner write", async () => {
  const { tools } = await request<{ tools: { name: string }[] }>("tools/list");
  expect(tools.find((tool) => tool.name === "schedule_workout")).toMatchObject({
    annotations: {
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: true,
    },
    inputSchema: {
      additionalProperties: false,
      required: expect.arrayContaining(["date", "label", "idempotencyKey"]),
      properties: { exerciseIds: { maxItems: 40 }, planId: { type: "string" } },
    },
  });
});

describe("MCP workout exercise sections", () => {
  it("advertises the optional Plan/Maybe field in both registered write tools", async () => {
    const { tools } = await request<{
      tools: { name: string; inputSchema: unknown }[];
    }>("tools/list");
    for (const name of ["create_workout_session", "update_workout_session"]) {
      const tool = tools.find((tool) => tool.name === name);
      expect(tool?.inputSchema).toMatchObject({
        properties: {
          exercises: {
            items: { properties: { section: { enum: ["plan", "maybe"] } } },
          },
        },
      });
      expect(tool?.inputSchema).not.toMatchObject({
        properties: {
          exercises: {
            items: { required: expect.arrayContaining(["section"]) },
          },
        },
      });
    }
  });

  it("stores Maybe in the native field and reads omitted sections as Plan", async () => {
    const created = await session("create_workout_session", {
      status: "in_progress",
      exercises: [bench, row],
    });
    expect((saved.lines as SessionLine[])[0]).not.toHaveProperty("section");
    expect((saved.lines as SessionLine[])[1].section).toBe("maybe");
    const read = await session("get_session", { sessionId: created.id });
    expect(read.lines.map(({ section }) => section)).toEqual(["plan", "maybe"]);
    expect(read.lines[1].sets[0].done).toBe(false);
  });

  it("preserves sections and metadata during a title edit and an exercise-list replacement", async () => {
    const created = await session("create_workout_session", {
      status: "in_progress",
      exercises: [bench, row],
    });
    const storedRow = (saved.lines as SessionLine[])[1];
    storedRow.alternates = [
      {
        exerciseId: "bench",
        nameSnapshot: "Bench press",
        metric: "weight_reps",
      },
    ];
    storedRow.sets[0].timedSetSec = 30;

    await session("update_workout_session", {
      sessionId: created.id,
      title: "Edited",
    });
    expect(update.mock.lastCall?.[1]).not.toHaveProperty("lines");
    const replaced = await session("update_workout_session", {
      sessionId: created.id,
      exercises: [{ exerciseId: "row", sets: [{ weight: 95, reps: 10 }] }],
    });
    expect(replaced.title).toBe("Edited");
    expect(replaced.lines).toEqual([storedRow]);
    expect(replaced.exerciseNotesByLineId).toEqual({
      [storedRow.lineId]: "If time",
    });

    const moved = await session("update_workout_session", {
      sessionId: created.id,
      exercises: [{ exerciseId: "row", section: "plan" }],
    });
    expect(moved.lines).toEqual([{ ...storedRow, section: "plan" }]);
    expect((saved.lines as SessionLine[])[0]).not.toHaveProperty("section");
  });

  it("keeps untouched Maybes until finish and excludes them from completed counts", async () => {
    const untouched = {
      exerciseId: "dip",
      section: "maybe",
      sets: [],
      note: "Optional",
    };
    const created = await session("create_workout_session", {
      status: "in_progress",
      exercises: [bench, untouched, row],
    });
    const finished = await session("update_workout_session", {
      sessionId: created.id,
      status: "completed",
    });
    expect(finished.lines).toEqual([created.lines[0], created.lines[2]]);
    expect(finished.exerciseCount).toBe(2);
    expect(finished.setCount).toBe(2);
    expect(finished.exerciseNotesByLineId).toEqual({
      [created.lines[2].lineId]: "If time",
    });
    const logged = await session("create_workout_session", {
      exercises: [bench, untouched, row],
    });
    expect(
      logged.lines.map(({ exerciseId, section }) => [exerciseId, section]),
    ).toEqual([
      ["bench", "plan"],
      ["row", "maybe"],
    ]);
  });

  it("rejects unsupported sections on create and on update before writing", async () => {
    const invalid = [{ ...bench, section: "later" }];
    expect(
      (await call("create_workout_session", { exercises: invalid })).isError,
    ).toBe(true);
    expect(
      (
        await call("update_workout_session", {
          sessionId: ref.id,
          exercises: invalid,
        })
      ).isError,
    ).toBe(true);
    expect(saved).toEqual({});
    expect(update).not.toHaveBeenCalled();
  });
});
