/**
 * Firestore Security Rules tests against the Firestore emulator
 * (`npm run test:rules`). Each test starts from an empty database; data a
 * test relies on is seeded with rules disabled.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Firestore,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

const PROJECT_ID = "demo-built-daily";
const ALICE = "alice";
const BOB = "bob";
const NOW = Timestamp.fromDate(new Date("2026-12-12T12:00:00Z"));

let env: RulesTestEnvironment;

/** A Firestore client signed in as `uid`, or signed out for null. */
function db(uid: string | null): Firestore {
  const context = uid
    ? env.authenticatedContext(uid)
    : env.unauthenticatedContext();
  return context.firestore() as unknown as Firestore;
}

async function seed(write: (firestore: Firestore) => Promise<void>) {
  await env.withSecurityRulesDisabled(async (context) => {
    await write(context.firestore() as unknown as Firestore);
  });
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(resolve(__dirname, "../../firestore.rules"), "utf8"),
    },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

// ── Fixtures: the smallest docs the rules accept ────────────────────────

function profile(extra: Record<string, unknown> = {}) {
  return {
    displayName: "Alice",
    timezone: "America/New_York",
    units: "imperial",
    onboardingCompletedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...extra,
  };
}

function session(extra: Record<string, unknown> = {}) {
  return {
    status: "in_progress",
    title: "Leg day",
    planId: null,
    workoutDate: "2026-12-12",
    workoutTime: "07:30",
    startedAt: NOW,
    endedAt: null,
    activeDurationSec: null,
    workoutNote: null,
    exerciseNotesByLineId: null,
    lines: [],
    exerciseCount: 0,
    setCount: 0,
    previewExerciseNames: [],
    ...extra,
  };
}

function scheduledWorkout(extra: Record<string, unknown> = {}) {
  return {
    dateKey: "2026-12-14",
    label: "Upper body",
    planId: null,
    exerciseIds: [],
    status: "planned",
    sessionId: null,
    createdAt: NOW,
    ...extra,
  };
}

function activity(extra: Record<string, unknown> = {}) {
  return {
    activityTypeId: "run",
    activityDate: "2026-12-12",
    activityTime: null,
    durationMin: 30,
    distanceMiles: 3,
    locationName: null,
    notes: null,
    visibility: "private",
    source: "manual",
    startedAt: null,
    endedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...extra,
  };
}

function bodyWeight(extra: Record<string, unknown> = {}) {
  return { dateKey: "2026-12-12", weightLbs: 180, createdAt: NOW, ...extra };
}

function publicProfile(extra: Record<string, unknown> = {}) {
  return {
    displayName: "Alice",
    profilePublic: true,
    currentStreak: 3,
    workoutsThisWeek: 2,
    lastWorkoutDateKey: "2026-12-12",
    activityByDay: { "2026-12-12": 1 },
    updatedAt: NOW,
    ...extra,
  };
}

function stepsSource(value: number) {
  return { value, updatedAt: NOW };
}

function dailyMetrics(
  sources: Record<string, ReturnType<typeof stepsSource>>,
  resolvedFrom: string,
) {
  return {
    dateKey: "2026-12-12",
    metrics: {
      steps: { value: sources[resolvedFrom]!.value, resolvedFrom, sources },
    },
    updatedAt: NOW,
  };
}

function challenge(extra: Record<string, unknown> = {}) {
  return {
    metric: "steps",
    rule: { kind: "total", target: 50000 },
    period: "week",
    startDate: "2026-12-06",
    endDate: "2026-12-12",
    groupId: null,
    completedAt: null,
    createdAt: NOW,
    updatedAt: NOW,
    ...extra,
  };
}

function group(extra: Record<string, unknown> = {}) {
  return {
    name: "Morning crew",
    createdBy: ALICE,
    createdAt: NOW,
    inviteCode: "ABC123",
    memberCount: 1,
    ...extra,
  };
}

function member(uid: string, role: "owner" | "member") {
  return {
    uid,
    displayName: uid === ALICE ? "Alice" : "Bob",
    role,
    joinedAt: NOW,
    lastWorkoutDateKey: null,
    lastWorkoutAt: null,
    currentStreak: 0,
    weeklyGoal: 3,
  };
}

/** Group `g1`, owned by Alice (alone), with active invite code ABC123. */
async function seedGroupWithInvite() {
  await seed(async (f) => {
    await setDoc(doc(f, "groups/g1"), group());
    await setDoc(doc(f, "groups/g1/members", ALICE), member(ALICE, "owner"));
    await setDoc(doc(f, "inviteCodes/ABC123"), {
      groupId: "g1",
      createdBy: ALICE,
      createdAt: NOW,
      active: true,
    });
  });
}

/** Group `g1`, owned by Alice, with Bob as a member. */
async function seedGroupWithBob() {
  await seed(async (f) => {
    await setDoc(doc(f, "groups/g1"), group({ memberCount: 2 }));
    await setDoc(doc(f, "groups/g1/members", ALICE), member(ALICE, "owner"));
    await setDoc(doc(f, "groups/g1/members", BOB), member(BOB, "member"));
  });
}

// ── users/{uid} ─────────────────────────────────────────────────────────

describe("user profile", () => {
  it("lets a user create and read their own profile", async () => {
    await assertSucceeds(setDoc(doc(db(ALICE), "users", ALICE), profile()));
    await assertSucceeds(getDoc(doc(db(ALICE), "users", ALICE)));
  });

  it("keeps a profile private from other users and signed-out visitors", async () => {
    await seed((f) => setDoc(doc(f, "users", ALICE), profile()));
    await assertFails(getDoc(doc(db(BOB), "users", ALICE)));
    await assertFails(getDoc(doc(db(null), "users", ALICE)));
  });

  it("rejects writes to someone else's profile", async () => {
    await assertFails(setDoc(doc(db(BOB), "users", ALICE), profile()));
  });

  it("rejects an invalid profile", async () => {
    await assertFails(
      setDoc(doc(db(ALICE), "users", ALICE), profile({ units: "stone" })),
    );
    await assertFails(
      setDoc(doc(db(ALICE), "users", ALICE), profile({ displayName: "" })),
    );
  });
});

// ── users/{uid}/sessions ────────────────────────────────────────────────

describe("workout sessions", () => {
  const path = `users/${ALICE}/sessions/s1`;

  it("lets the owner autosave an in-progress workout and finish it", async () => {
    await assertSucceeds(setDoc(doc(db(ALICE), path), session()));
    await assertSucceeds(
      setDoc(
        doc(db(ALICE), path),
        session({ status: "completed", endedAt: NOW }),
      ),
    );
  });

  it("keeps sessions private to their owner", async () => {
    await seed((f) => setDoc(doc(f, path), session()));
    await assertSucceeds(getDoc(doc(db(ALICE), path)));
    await assertFails(getDoc(doc(db(BOB), path)));
    await assertFails(getDocs(collection(db(BOB), `users/${ALICE}/sessions`)));
    await assertFails(setDoc(doc(db(BOB), path), session()));
  });

  it("requires an end time on a finished workout and none while in progress", async () => {
    await assertFails(
      setDoc(doc(db(ALICE), path), session({ status: "completed" })),
    );
    await assertFails(setDoc(doc(db(ALICE), path), session({ endedAt: NOW })));
  });

  it("rejects statuses the app never writes", async () => {
    await assertFails(
      setDoc(doc(db(ALICE), path), session({ status: "discarded" })),
    );
  });

  it("rejects an exercise count that doesn't match the lines", async () => {
    await assertFails(
      setDoc(doc(db(ALICE), path), session({ exerciseCount: 2 })),
    );
  });

  it("rejects a session missing required fields", async () => {
    const { previewExerciseNames: _omit, ...partial } = session();
    await assertFails(setDoc(doc(db(ALICE), path), partial));
  });
});

// ── users/{uid}/scheduledWorkouts ───────────────────────────────────────

describe("planner rows", () => {
  const path = `users/${ALICE}/scheduledWorkouts/p1`;

  it("lets the owner plan a day, with or without a date", async () => {
    await assertSucceeds(setDoc(doc(db(ALICE), path), scheduledWorkout()));
    await assertSucceeds(
      setDoc(
        doc(db(ALICE), `users/${ALICE}/scheduledWorkouts/p2`),
        scheduledWorkout({ dateKey: null }),
      ),
    );
  });

  it("keeps createdAt fixed after creation", async () => {
    await seed((f) => setDoc(doc(f, path), scheduledWorkout()));
    await assertSucceeds(updateDoc(doc(db(ALICE), path), { label: "Legs" }));
    await assertFails(
      updateDoc(doc(db(ALICE), path), {
        createdAt: Timestamp.fromDate(new Date("2026-01-01T00:00:00Z")),
      }),
    );
  });

  it("links a session only to a completed row", async () => {
    await assertFails(
      setDoc(doc(db(ALICE), path), scheduledWorkout({ sessionId: "s1" })),
    );
    await assertSucceeds(
      setDoc(
        doc(db(ALICE), path),
        scheduledWorkout({ status: "completed", sessionId: "s1" }),
      ),
    );
  });
});

// ── users/{uid}/settings ────────────────────────────────────────────────

describe("settings", () => {
  it("accepts starred exercises and a weekly goal", async () => {
    await assertSucceeds(
      setDoc(doc(db(ALICE), `users/${ALICE}/settings/favorites`), {
        exerciseIds: ["barbell-back-squat"],
        updatedAt: NOW,
      }),
    );
    await assertSucceeds(
      setDoc(doc(db(ALICE), `users/${ALICE}/settings/progress`), {
        weeklyGoal: 3,
        goalWeightLbs: null,
        updatedAt: NOW,
      }),
    );
  });

  it("rejects unknown settings docs, extra fields and out-of-range goals", async () => {
    await assertFails(
      setDoc(doc(db(ALICE), `users/${ALICE}/settings/theme`), {
        updatedAt: NOW,
      }),
    );
    await assertFails(
      setDoc(doc(db(ALICE), `users/${ALICE}/settings/favorites`), {
        exerciseIds: [],
        updatedAt: NOW,
        extra: true,
      }),
    );
    await assertFails(
      setDoc(doc(db(ALICE), `users/${ALICE}/settings/progress`), {
        weeklyGoal: 1,
        goalWeightLbs: null,
        updatedAt: NOW,
      }),
    );
  });
});

// ── users/{uid}/dailyMetrics ────────────────────────────────────────────

describe("daily metrics", () => {
  const path = `users/${ALICE}/dailyMetrics/2026-12-12`;

  it("lets the app write a manual step count", async () => {
    await assertSucceeds(
      setDoc(
        doc(db(ALICE), path),
        dailyMetrics({ manual: stepsSource(5000) }, "manual"),
      ),
    );
  });

  it("leaves synced sources to the server", async () => {
    await assertFails(
      setDoc(
        doc(db(ALICE), path),
        dailyMetrics({ apple_health: stepsSource(8000) }, "apple_health"),
      ),
    );
  });

  it("lets a manual value override a synced one without changing it", async () => {
    await seed((f) =>
      setDoc(
        doc(f, path),
        dailyMetrics({ apple_health: stepsSource(8000) }, "apple_health"),
      ),
    );
    await assertSucceeds(
      setDoc(
        doc(db(ALICE), path),
        dailyMetrics(
          { apple_health: stepsSource(8000), manual: stepsSource(9000) },
          "manual",
        ),
      ),
    );
    await assertFails(
      setDoc(
        doc(db(ALICE), path),
        dailyMetrics(
          { apple_health: stepsSource(12000), manual: stepsSource(9000) },
          "manual",
        ),
      ),
    );
  });

  it("requires the doc id to match its dateKey", async () => {
    await assertFails(
      setDoc(
        doc(db(ALICE), `users/${ALICE}/dailyMetrics/2026-12-11`),
        dailyMetrics({ manual: stepsSource(5000) }, "manual"),
      ),
    );
  });
});

// ── users/{uid}/challenges ──────────────────────────────────────────────

describe("step challenges", () => {
  const path = `users/${ALICE}/challenges/c1`;

  it("lets the owner start a personal challenge", async () => {
    await assertSucceeds(setDoc(doc(db(ALICE), path), challenge()));
  });

  it("rejects group challenges for now", async () => {
    await assertFails(
      setDoc(doc(db(ALICE), path), challenge({ groupId: "g1" })),
    );
  });

  it("allows changing the rule but not the dates", async () => {
    await seed((f) => setDoc(doc(f, path), challenge()));
    await assertSucceeds(
      updateDoc(doc(db(ALICE), path), {
        rule: { kind: "total", target: 60000 },
      }),
    );
    await assertFails(
      updateDoc(doc(db(ALICE), path), { startDate: "2026-12-07" }),
    );
  });
});

// ── groups ──────────────────────────────────────────────────────────────

describe("groups", () => {
  it("lets a user create a group they own and add themselves as owner", async () => {
    const f = db(ALICE);
    await assertSucceeds(setDoc(doc(f, "groups/g1"), group()));
    await assertSucceeds(
      setDoc(doc(f, "groups/g1/members", ALICE), member(ALICE, "owner")),
    );
  });

  it("rejects a group created on someone else's behalf or with a wrong cap", async () => {
    await assertFails(setDoc(doc(db(BOB), "groups/g1"), group()));
    await assertFails(
      setDoc(
        doc(db(ALICE), "groups/g1"),
        group({ kind: "buddy", maxMembers: 12 }),
      ),
    );
  });

  it("hides a group from non-members, but lets them check their own row", async () => {
    await seed(async (f) => {
      await setDoc(doc(f, "groups/g1"), group());
      await setDoc(doc(f, "groups/g1/members", ALICE), member(ALICE, "owner"));
    });
    await assertFails(getDoc(doc(db(BOB), "groups/g1")));
    await assertFails(getDoc(doc(db(BOB), "groups/g1/members", ALICE)));
    await assertSucceeds(getDoc(doc(db(BOB), "groups/g1/members", BOB)));
  });

  it("lets a user join with an active invite code by adding their own row and bumping the count", async () => {
    await seedGroupWithInvite();
    const f = db(BOB);
    const join = writeBatch(f);
    join.update(doc(f, "groups/g1"), { memberCount: 2 });
    join.set(doc(f, "groups/g1/members", BOB), {
      ...member(BOB, "member"),
      inviteCode: "ABC123",
    });
    await assertSucceeds(join.commit());
    await assertSucceeds(getDoc(doc(f, "groups/g1")));
  });

  it("rejects joining with no invite code, even knowing the group id", async () => {
    await seedGroupWithInvite();
    const f = db(BOB);
    const join = writeBatch(f);
    join.update(doc(f, "groups/g1"), { memberCount: 2 });
    join.set(doc(f, "groups/g1/members", BOB), member(BOB, "member"));
    await assertFails(join.commit());
  });

  it("rejects joining with a deactivated (rotated) code", async () => {
    await seedGroupWithInvite();
    await seed((f) =>
      setDoc(doc(f, "inviteCodes/ABC123"), { active: false }, { merge: true }),
    );
    const f = db(BOB);
    const join = writeBatch(f);
    join.update(doc(f, "groups/g1"), { memberCount: 2 });
    join.set(doc(f, "groups/g1/members", BOB), {
      ...member(BOB, "member"),
      inviteCode: "ABC123",
    });
    await assertFails(join.commit());
  });

  it("rejects joining with another group's code", async () => {
    await seedGroupWithInvite();
    await seed(async (f) => {
      await setDoc(doc(f, "groups/g2"), group({ createdBy: BOB }));
      await setDoc(doc(f, "inviteCodes/OTHER1"), {
        groupId: "g2",
        createdBy: BOB,
        createdAt: NOW,
        active: true,
      });
    });
    const f = db("carol");
    const join = writeBatch(f);
    join.update(doc(f, "groups/g1"), { memberCount: 2 });
    join.set(doc(f, "groups/g1/members", "carol"), {
      ...member("carol", "member"),
      inviteCode: "OTHER1",
    });
    await assertFails(join.commit());
  });

  it("rejects a member row created without bumping the count", async () => {
    await seedGroupWithInvite();
    await assertFails(
      setDoc(doc(db(BOB), "groups/g1/members", BOB), {
        ...member(BOB, "member"),
        inviteCode: "ABC123",
      }),
    );
  });

  it("keeps a member's invite code fixed on later updates", async () => {
    await seedGroupWithBob();
    await assertSucceeds(
      updateDoc(doc(db(BOB), "groups/g1/members", BOB), { currentStreak: 2 }),
    );
    await assertFails(
      updateDoc(doc(db(BOB), "groups/g1/members", BOB), {
        inviteCode: "XYZ789",
      }),
    );
  });

  it("stops a joiner from claiming the owner role or a full group", async () => {
    await seed(async (f) => {
      await setDoc(doc(f, "groups/g1"), group());
      await setDoc(doc(f, "groups/full"), group({ memberCount: 12 }));
    });
    const f = db(BOB);
    await assertFails(
      setDoc(doc(f, "groups/g1/members", BOB), member(BOB, "owner")),
    );
    await assertFails(
      setDoc(doc(f, "groups/full/members", BOB), member(BOB, "member")),
    );
  });

  it("never lets a user write another member's row", async () => {
    await seedGroupWithBob();
    await assertFails(
      updateDoc(doc(db(BOB), "groups/g1/members", ALICE), {
        currentStreak: 99,
      }),
    );
  });

  it("only accepts cheers whose id and sender match the signed-in member", async () => {
    await seedGroupWithBob();
    const f = db(BOB);
    const cheer = {
      groupId: "g1",
      fromUid: BOB,
      toUid: ALICE,
      dateKey: "2026-12-12",
    };
    await assertSucceeds(
      setDoc(doc(f, "groups/g1/cheers/2026-12-12_alice_bob"), cheer),
    );
    await assertFails(setDoc(doc(f, "groups/g1/cheers/wrong-id"), cheer));
    await assertFails(
      setDoc(doc(f, "groups/g1/cheers/2026-12-12_bob_alice"), {
        ...cheer,
        fromUid: ALICE,
        toUid: BOB,
      }),
    );
    await assertFails(
      setDoc(doc(f, "groups/g1/cheers/2026-12-12_bob_bob"), {
        ...cheer,
        toUid: BOB,
      }),
    );
  });

  it("rejects cheers with extra fields or for someone outside the group", async () => {
    await seedGroupWithBob();
    const f = db(BOB);
    const cheer = {
      groupId: "g1",
      fromUid: BOB,
      toUid: ALICE,
      dateKey: "2026-12-12",
      createdAt: NOW,
    };
    await assertFails(
      setDoc(doc(f, "groups/g1/cheers/2026-12-12_alice_bob"), {
        ...cheer,
        note: "extra",
      }),
    );
    await assertFails(
      setDoc(doc(f, "groups/g1/cheers/2026-12-12_carol_bob"), {
        ...cheer,
        toUid: "carol",
      }),
    );
  });

  it("caps a member's self-reported streak", async () => {
    await seedGroupWithBob();
    const f = db(BOB);
    await assertSucceeds(
      updateDoc(doc(f, "groups/g1/members", BOB), { currentStreak: 12 }),
    );
    await assertFails(
      updateDoc(doc(f, "groups/g1/members", BOB), { currentStreak: 10001 }),
    );
  });
});

// ── inviteCodes, invitePreviews ─────────────────────────────────────────

describe("invites", () => {
  beforeEach(async () => {
    await seed(async (f) => {
      await setDoc(doc(f, "inviteCodes/ABC123"), {
        groupId: "g1",
        createdBy: ALICE,
        createdAt: NOW,
        active: true,
      });
      await setDoc(doc(f, "invitePreviews/ABC123"), { groupName: "Crew" });
    });
  });

  it("lets a signed-in user look up a code they have, but not list codes", async () => {
    await assertSucceeds(getDoc(doc(db(BOB), "inviteCodes/ABC123")));
    await assertFails(getDocs(collection(db(BOB), "inviteCodes")));
    await assertFails(getDoc(doc(db(null), "inviteCodes/ABC123")));
  });

  it("only lets a group's owner mint invite codes for it", async () => {
    await seed((f) => setDoc(doc(f, "groups/g1"), group()));
    const code = (createdBy: string) => ({
      groupId: "g1",
      createdBy,
      createdAt: NOW,
      active: true,
    });
    await assertSucceeds(
      setDoc(doc(db(ALICE), "inviteCodes/NEW111"), code(ALICE)),
    );
    await assertFails(setDoc(doc(db(BOB), "inviteCodes/NEW222"), code(BOB)));
  });

  it("lets a new group and its first code be written in one batch", async () => {
    const f = db(ALICE);
    const setup = writeBatch(f);
    setup.set(doc(f, "groups/g9"), group({ inviteCode: "NEW999" }));
    setup.set(doc(f, "inviteCodes/NEW999"), {
      groupId: "g9",
      createdBy: ALICE,
      createdAt: NOW,
      active: true,
    });
    await assertSucceeds(setup.commit());
  });

  it("shows a signed-out visitor the preview for their link only", async () => {
    await assertSucceeds(getDoc(doc(db(null), "invitePreviews/ABC123")));
    await assertFails(getDocs(collection(db(null), "invitePreviews")));
  });
});

// ── publicProfiles ──────────────────────────────────────────────────────

describe("public profiles", () => {
  it("are readable when public, and only by their owner when not", async () => {
    await seed(async (f) => {
      await setDoc(doc(f, "publicProfiles", ALICE), { profilePublic: true });
      await setDoc(doc(f, "publicProfiles", BOB), { profilePublic: false });
    });
    await assertSucceeds(getDoc(doc(db(null), "publicProfiles", ALICE)));
    await assertFails(getDoc(doc(db(ALICE), "publicProfiles", BOB)));
    await assertSucceeds(getDoc(doc(db(BOB), "publicProfiles", BOB)));
  });

  it("accept only the known fields, so nothing private can be published", async () => {
    const f = db(ALICE);
    await assertSucceeds(
      setDoc(doc(f, "publicProfiles", ALICE), publicProfile()),
    );
    await assertFails(
      setDoc(
        doc(f, "publicProfiles", ALICE),
        publicProfile({ bodyWeightLbs: 180 }),
      ),
    );
    await assertFails(
      setDoc(
        doc(f, "publicProfiles", ALICE),
        publicProfile({ currentStreak: 10001 }),
      ),
    );
    await assertFails(
      setDoc(doc(db(BOB), "publicProfiles", ALICE), publicProfile()),
    );
  });
});

// ── activities, bodyWeight ──────────────────────────────────────────────

describe("activities and body weight", () => {
  const activityPath = `users/${ALICE}/activities/a1`;
  const weightPath = `users/${ALICE}/bodyWeight/w1`;
  const LATER = Timestamp.fromDate(new Date("2026-12-13T12:00:00Z"));

  it("lets the owner edit an activity with the same checks as create", async () => {
    await seed((f) => setDoc(doc(f, activityPath), activity()));
    const f = db(ALICE);
    await assertSucceeds(
      setDoc(
        doc(f, activityPath),
        activity({ durationMin: 45, updatedAt: LATER }),
      ),
    );
    await assertFails(
      setDoc(doc(f, activityPath), activity({ durationMin: 5000 })),
    );
    await assertFails(
      setDoc(doc(f, activityPath), activity({ notes: "x".repeat(401) })),
    );
  });

  it("never lets an activity edit change its source, visibility or createdAt", async () => {
    await seed((f) => setDoc(doc(f, activityPath), activity()));
    const f = db(ALICE);
    await assertFails(
      updateDoc(doc(f, activityPath), { source: "apple_health" }),
    );
    await assertFails(
      updateDoc(doc(f, activityPath), { visibility: "public" }),
    );
    await assertFails(updateDoc(doc(f, activityPath), { createdAt: LATER }));
  });

  it("keeps other users out of someone's activities", async () => {
    await seed((f) => setDoc(doc(f, activityPath), activity()));
    await assertFails(getDoc(doc(db(BOB), activityPath)));
    await assertFails(
      setDoc(doc(db(BOB), activityPath), activity({ durationMin: 10 })),
    );
  });

  it("validates body-weight edits like new entries", async () => {
    await seed((f) => setDoc(doc(f, weightPath), bodyWeight()));
    const f = db(ALICE);
    await assertSucceeds(updateDoc(doc(f, weightPath), { weightLbs: 179.5 }));
    await assertFails(updateDoc(doc(f, weightPath), { weightLbs: -1 }));
    await assertFails(updateDoc(doc(f, weightPath), { weightLbs: "heavy" }));
    await assertFails(updateDoc(doc(f, weightPath), { dateKey: "yesterday" }));
    await assertFails(updateDoc(doc(f, weightPath), { createdAt: LATER }));
    await assertFails(updateDoc(doc(db(BOB), weightPath), { weightLbs: 150 }));
  });
});

// ── Admin-SDK-only collections ──────────────────────────────────────────

describe("server-only collections", () => {
  for (const path of [
    "mcpTokens/token-hash",
    `calendarFeeds/${ALICE}`,
    "oauthClients/client",
    "oauthCodes/code-hash",
    "oauthRefreshTokens/token-hash",
  ]) {
    it(`denies client reads and writes to ${path.split("/")[0]}`, async () => {
      await assertFails(getDoc(doc(db(ALICE), path)));
      await assertFails(setDoc(doc(db(ALICE), path), { uid: ALICE }));
    });
  }
});
