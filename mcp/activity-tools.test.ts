// @vitest-environment node
import { createMcpHandler } from "@modelcontextprotocol/server";
import { Timestamp } from "firebase-admin/firestore";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { syncWorkoutSignalsForUser } from "@/lib/workout-signals-admin";
import { createBuiltDailyServer } from "./create-server";

vi.mock("@/lib/firebase-admin", () => ({
  getAdminFirestore: () => firestore,
}));
vi.mock("@/lib/workout-signals-admin", () => ({
  syncWorkoutSignalsForUser: vi.fn(),
}));

/** In-memory `users/{uid}/activities`, enough for the activity tools. */
let docs: Map<string, Record<string, unknown>>;
let nextId: number;
let queries: { filters: unknown[][]; limit: number | null }[];

type Filter = [string, string, unknown];

function makeQuery(filters: Filter[] = [], max: number | null = null) {
  return {
    orderBy: () => makeQuery(filters, max),
    where: (field: string, op: string, value: unknown) =>
      makeQuery([...filters, [field, op, value]], max),
    limit: (n: number) => makeQuery(filters, n),
    get: async () => {
      queries.push({ filters, limit: max });
      const rows = [...docs.entries()]
        .filter(([, data]) =>
          filters.every(([field, op, value]) => {
            const actual = data[field] as string;
            if (op === "==") return actual === value;
            if (op === ">=") return actual >= (value as string);
            return actual <= (value as string);
          }),
        )
        .sort(([, a], [, b]) =>
          String(b.activityDate).localeCompare(String(a.activityDate)),
        )
        .slice(0, max ?? undefined);
      return {
        docs: rows.map(([id, data]) => ({ id, data: () => data })),
      };
    },
  };
}

const activities = {
  ...makeQuery(),
  add: async (data: Record<string, unknown>) => {
    const id = `activity-${nextId++}`;
    docs.set(id, data);
    return { id };
  },
  doc: (id: string) => ({
    get: async () => ({
      id,
      exists: docs.has(id),
      data: () => docs.get(id),
    }),
    set: async (data: Record<string, unknown>) => {
      docs.set(id, data);
    },
    delete: async () => {
      docs.delete(id);
    },
  }),
};
const firestore = {
  collection: (name: string) =>
    name === "activities" ? activities : firestore,
  doc: () => firestore,
};

const handler = createMcpHandler(() => createBuiltDailyServer("test-user"));

type ToolReply = { isError?: boolean; content: { text: string }[] };
type ActivityReply = {
  id: string;
  activityTypeId: string;
  activityTypeName: string;
  activityDate: string;
  activityTime: string | null;
  durationMin: number | null;
  distanceMiles: number | null;
  locationName: string | null;
  notes: string | null;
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

async function ok<T>(name: string, args: object): Promise<T> {
  const response = await call(name, args);
  expect(response.isError, response.content[0].text).toBeFalsy();
  return JSON.parse(response.content[0].text) as T;
}

function storedActivity(fields: Record<string, unknown>) {
  const at = Timestamp.fromDate(new Date("2026-12-01T12:00:00Z"));
  return {
    activityTime: null,
    durationMin: null,
    distanceMiles: null,
    locationName: null,
    notes: null,
    visibility: "private",
    source: "manual",
    startedAt: null,
    endedAt: null,
    createdAt: at,
    updatedAt: at,
    ...fields,
  };
}

beforeEach(() => {
  docs = new Map();
  nextId = 1;
  queries = [];
  vi.mocked(syncWorkoutSignalsForUser).mockClear();
});

describe("MCP activity tools", () => {
  it("offers only loggable types and leaves retired ones out", async () => {
    const { tools } = await request<{
      tools: { name: string; inputSchema: { properties: object } }[];
    }>("tools/list");
    const log = tools.find((tool) => tool.name === "log_activity");
    const types = (
      log?.inputSchema.properties as { activityTypeId: { enum: string[] } }
    ).activityTypeId.enum;
    expect(types).toContain("walk");
    expect(types).toContain("tennis");
    expect(types).not.toContain("dog-walk");
    expect(tools.map((tool) => tool.name)).toEqual(
      expect.arrayContaining([
        "list_activities",
        "get_activity",
        "log_activity",
        "update_activity",
        "delete_activity",
      ]),
    );
  });

  it("logs an activity in the app's format and syncs show-up signals", async () => {
    const logged = await ok<ActivityReply>("log_activity", {
      activityTypeId: "walk",
      activityDate: "2026-12-14",
      activityTime: "07:30",
      durationMin: 40,
      distanceMiles: 1.857,
      locationName: " Prospect Park ",
    });
    expect(logged).toMatchObject({
      id: "activity-1",
      activityTypeName: "Walk",
      distanceMiles: 1.86,
      locationName: "Prospect Park",
      notes: null,
    });
    const stored = docs.get("activity-1")!;
    expect(stored).toMatchObject({
      activityTypeId: "walk",
      activityDate: "2026-12-14",
      visibility: "private",
      source: "manual",
      startedAt: null,
    });
    expect(stored.createdAt).toBeInstanceOf(Timestamp);
    expect(syncWorkoutSignalsForUser).toHaveBeenCalledWith("test-user");
  });

  it("rejects a distance on a type without one, and retired types, before writing", async () => {
    const tennis = await call("log_activity", {
      activityTypeId: "tennis",
      activityDate: "2026-12-14",
      distanceMiles: 2,
    });
    expect(tennis.isError).toBe(true);
    expect(tennis.content[0].text).toMatch(/distance/);
    const retired = await call("log_activity", {
      activityTypeId: "dog-walk",
      activityDate: "2026-12-14",
    });
    expect(retired.isError).toBe(true);
    expect(docs.size).toBe(0);
  });

  it("lists newest first, filtered by day range and type", async () => {
    docs.set(
      "a",
      storedActivity({ activityTypeId: "walk", activityDate: "2026-12-10" }),
    );
    docs.set(
      "b",
      storedActivity({ activityTypeId: "bike", activityDate: "2026-12-12" }),
    );
    docs.set(
      "c",
      storedActivity({ activityTypeId: "walk", activityDate: "2026-12-13" }),
    );
    docs.set("bad", { activityTypeId: "walk" });

    const all = await ok<{ activities: ActivityReply[] }>(
      "list_activities",
      {},
    );
    expect(all.activities.map((a) => a.id)).toEqual(["c", "b", "a"]);

    const walks = await ok<{ activities: ActivityReply[] }>("list_activities", {
      activityTypeId: "walk",
      from: "2026-12-11",
      limit: 5,
    });
    expect(walks.activities.map((a) => a.id)).toEqual(["c"]);
    expect(queries.at(-1)).toEqual({
      filters: [
        ["activityTypeId", "==", "walk"],
        ["activityDate", ">=", "2026-12-11"],
      ],
      limit: 5,
    });
  });

  it("updates only the fields sent, clears with null, and keeps createdAt", async () => {
    docs.set(
      "a",
      storedActivity({
        activityTypeId: "walk",
        activityDate: "2026-12-10",
        durationMin: 30,
        distanceMiles: 1.5,
        notes: "With Rex",
      }),
    );
    const updated = await ok<ActivityReply>("update_activity", {
      activityId: "a",
      durationMin: 45,
      notes: null,
    });
    expect(updated).toMatchObject({
      activityDate: "2026-12-10",
      durationMin: 45,
      distanceMiles: 1.5,
      notes: null,
    });
    expect(docs.get("a")!.createdAt).toEqual(
      Timestamp.fromDate(new Date("2026-12-01T12:00:00Z")),
    );
    expect(syncWorkoutSignalsForUser).toHaveBeenCalledTimes(1);

    const tennis = await ok<ActivityReply>("update_activity", {
      activityId: "a",
      activityTypeId: "tennis",
    });
    expect(tennis.distanceMiles).toBeNull();
  });

  it("deletes one activity, returns it, and resyncs signals", async () => {
    docs.set(
      "a",
      storedActivity({ activityTypeId: "walk", activityDate: "2026-12-10" }),
    );
    docs.set(
      "b",
      storedActivity({ activityTypeId: "bike", activityDate: "2026-12-11" }),
    );
    const result = await ok<{ deleted: ActivityReply }>("delete_activity", {
      activityId: "a",
    });
    expect(result.deleted).toMatchObject({ id: "a", activityTypeId: "walk" });
    expect([...docs.keys()]).toEqual(["b"]);
    expect(syncWorkoutSignalsForUser).toHaveBeenCalledWith("test-user");
  });

  it("reports a missing activity", async () => {
    expect((await call("get_activity", { activityId: "nope" })).isError).toBe(
      true,
    );
    expect(
      (await call("update_activity", { activityId: "nope", durationMin: 5 }))
        .isError,
    ).toBe(true);
    expect(
      (await call("delete_activity", { activityId: "nope" })).isError,
    ).toBe(true);
    expect(syncWorkoutSignalsForUser).not.toHaveBeenCalled();
  });
});
