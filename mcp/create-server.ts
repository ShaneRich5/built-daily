import { documentId, startScheduledWorkout } from "./start-workout";
import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { NOTE_LIMITS } from "@/lib/workout-types";
import { filterCatalogExercises } from "../lib/exercise-catalog";
import { listWorkoutsByDate } from "./workout-lookup";
import { getExerciseHistory } from "./exercise-history";
import {
  createWorkoutSession,
  getSessionById,
  listRecentSessions,
  updateWorkoutSession,
} from "./firestore";
import { addSetsToSession } from "./add-sets";
import { logDailyMetric } from "./daily-metrics";
import {
  addExerciseToSession,
  updateExerciseInSession,
} from "./exercise-lines";
import {
  getPlan,
  listPlans,
  listScheduledWorkouts,
  scheduleWorkout,
} from "./planner";
import { changeScheduledWorkout } from "./edit-scheduled-workout";
import {
  deleteActivity,
  DISTANCE_ACTIVITY_TYPE_IDS,
  getActivityById,
  listActivities,
  LOGGABLE_ACTIVITY_TYPE_IDS,
  logActivity,
  updateActivity,
} from "./activities";

const readOnly = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

/** Creates new documents; doesn't overwrite/lose existing data. */
const write = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false,
} as const;

/** Can overwrite/lose existing data (e.g. replacing the exercise list). */
const writeDestructive = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
} as const;

function textResult(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function errorResult(message: string) {
  return {
    content: [{ type: "text" as const, text: message }],
    isError: true,
  };
}

const setInputSchema = z.object({
  weight: z
    .number()
    .optional()
    .describe("Weight used, for weighted exercises."),
  reps: z.number().int().optional().describe("Reps performed."),
  durationSec: z
    .number()
    .int()
    .optional()
    .describe("Duration in seconds, for timed or cardio exercises."),
  distanceMiles: z
    .number()
    .optional()
    .describe("Distance in miles, for cardio exercises."),
  paceMph: z.number().optional().describe("Pace in mph, for cardio exercises."),
  inclinePercent: z
    .number()
    .optional()
    .describe("Treadmill incline percent, for cardio exercises."),
  resistanceLevel: z
    .number()
    .optional()
    .describe("Resistance level, for cardio exercises."),
  note: z.string().max(200).optional().describe("Note for this set."),
  done: z
    .boolean()
    .optional()
    .describe("Pass false for a set that has not been checked off."),
});

const sectionSchema = z
  .enum(["plan", "maybe"])
  .describe(
    '"plan" = doing it; "maybe" = optional, only if there\'s time. Maybes nobody started are left out when the workout is finished.',
  );

export const exerciseInputSchema = z.object({
  exerciseId: z
    .string()
    .min(1)
    .describe("Catalog exercise ID from search_exercises."),
  note: z.string().max(400).optional().describe("Note for this exercise."),
  section: sectionSchema
    .optional()
    .describe(
      '"plan" (doing it) or "maybe" (optional, only if there\'s time). Omit for Plan on a new exercise, or to leave an existing one where it is.',
    ),
  sets: z
    .array(setInputSchema)
    .max(40)
    .describe(
      "Sets performed, in order. Only the fields relevant to the exercise's metric are kept (e.g. weight+reps for weight_reps, duration+pace for cardio).",
    ),
});

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const updateExerciseInputSchema = exerciseInputSchema.extend({
  exerciseId: exerciseInputSchema.shape.exerciseId.describe(
    "Catalog exercise ID or an existing exercise ID from get_session.",
  ),
  sets: exerciseInputSchema.shape.sets
    .optional()
    .describe(
      "Replacement sets. Omit to keep the existing sets for this exercise.",
    ),
});

const commonSessionFields = {
  title: z
    .string()
    .max(200)
    .optional()
    .describe('Workout title. Defaults to "Workout on <date>" when omitted.'),
  status: z
    .enum(["completed", "in_progress"])
    .optional()
    .describe('Defaults to "completed".'),
  workoutDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .describe("Journal calendar day, YYYY-MM-DD."),
  workoutTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .optional()
    .describe("Local clock time, HH:mm (24h)."),
  workoutNote: z.string().max(500).optional().describe("Overall workout note."),
  startedAt: z
    .string()
    .datetime()
    .optional()
    .describe("ISO instant the workout started. Defaults to now."),
  endedAt: z
    .string()
    .datetime()
    .optional()
    .describe(
      "ISO instant the workout ended. Defaults to now for completed sessions; ignored for in_progress.",
    ),
};

const activityTypeSchema = z
  .enum(LOGGABLE_ACTIVITY_TYPE_IDS)
  .describe(
    'Activity type. Use "other" for anything that isn\'t listed and say what it was in notes.',
  );

/** Optional activity fields. On update, null clears a field and omitting it keeps it. */
const activityDetailFields = {
  activityTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
    .nullable()
    .optional()
    .describe("Local clock time it started, HH:mm (24h)."),
  durationMin: z
    .number()
    .int()
    .min(1)
    .max(1440)
    .nullable()
    .optional()
    .describe("How long it lasted, in whole minutes."),
  distanceMiles: z
    .number()
    .positive()
    .max(500)
    .nullable()
    .optional()
    .describe(
      `Distance in miles. Only for: ${DISTANCE_ACTIVITY_TYPE_IDS.join(", ")}.`,
    ),
  locationName: z
    .string()
    .max(120)
    .nullable()
    .optional()
    .describe('Where it happened, e.g. "Prospect Park".'),
  notes: z.string().max(400).nullable().optional().describe("Free-form note."),
};

/** Shared read-only + write tool set for stdio and HTTP MCP, scoped to one Firebase uid. */
export function createBuiltDailyServer(uid: string): McpServer {
  const server = new McpServer({
    name: "built-daily",
    version: "0.1.0",
  });

  server.registerTool(
    "list_recent_sessions",
    {
      title: "List recent sessions",
      description:
        "List the most recent workout sessions for the authenticated user, newest workout day first. " +
        'Includes unfinished (in_progress) sessions by default, so check each row\'s "status". For a specific day or full exercise names, use list_workouts_by_date.',
      inputSchema: z.object({
        limit: z
          .number()
          .int()
          .min(1)
          .max(40)
          .optional()
          .describe("How many sessions to return in total (default 10)."),
        status: z
          .enum(["all", "completed", "in_progress"])
          .optional()
          .describe('Which sessions to include. Defaults to "all".'),
      }),
      annotations: readOnly,
    },
    async ({ limit, status }) => {
      try {
        const result = await listRecentSessions(
          uid,
          limit ?? 10,
          status ?? "all",
        );
        return textResult(result);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "list_workouts_by_date",
    {
      title: "List workouts by date",
      description:
        "Find workouts on a day or inclusive date range, newest day first. Sessions use their journal date or UTC start day if unset. " +
        "Use completed for what the user did, in_progress for unfinished sessions, planned for unstarted plans. Omit status for all three. " +
        "Session exercise names are saved lines, not proof of performed sets. If truncated, narrow the dates or filter by status before drawing conclusions.",
      inputSchema: z.strictObject({
        from: z.iso
          .date()
          .describe("Local YYYY-MM-DD to check or first day of a range."),
        to: z.iso
          .date()
          .optional()
          .describe("Last day, inclusive. Omit for one day."),
        status: z.enum(["completed", "in_progress", "planned"]).optional(),
        limit: z
          .number()
          .int()
          .min(1)
          .max(40)
          .optional()
          .describe("Maximum rows returned (default 20)."),
      }),
      annotations: readOnly,
    },
    async (input) => {
      try {
        return textResult(await listWorkoutsByDate(uid, input));
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "get_session",
    {
      title: "Get session",
      description:
        "Fetch one workout session by id for the authenticated user, including exercises and sets. Each " +
        'line has a lineId and a section: "plan", or "maybe" for optional exercises.',
      inputSchema: z.object({
        sessionId: z.string().min(1).describe("Firestore session document id."),
      }),
      annotations: readOnly,
    },
    async ({ sessionId }) => {
      try {
        const session = await getSessionById(uid, sessionId.trim());
        if (!session) {
          return errorResult(`Session not found: ${sessionId}`);
        }
        return textResult(session);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "search_exercises",
    {
      title: "Search exercises",
      description:
        "Search the in-memory exercise catalog by name, id, or muscle group. No Firestore.",
      inputSchema: z.object({
        query: z
          .string()
          .describe(
            "Name, id, or muscle group (e.g. bench, chest). Empty returns the full catalog.",
          ),
      }),
      annotations: readOnly,
    },
    async ({ query }) => {
      const exercises = filterCatalogExercises(query).map((ex) => ({
        id: ex.id,
        name: ex.name,
        metric: ex.metric,
        primary: ex.primary ?? null,
        secondary: ex.secondary ?? [],
      }));
      return textResult({ query, count: exercises.length, exercises });
    },
  );

  server.registerTool(
    "get_exercise_history",
    {
      title: "Get exercise history",
      description:
        "Recent completed sessions that include one exercise (newest first), with the sets logged each time, " +
        'plus the best set. "best" is by estimated 1RM for weight_reps, most reps for bodyweight_reps, longest ' +
        'durationSec for duration, and longest distanceMiles for cardio. Use it to answer "what did I do last ' +
        'time?" or to suggest a weight. Weights are in lbs. Scans the last 100 completed sessions.',
      inputSchema: z.object({
        exerciseId: z
          .string()
          .min(1)
          .describe(
            "Exercise id — look it up with search_exercises, or use a custom-* id from get_session.",
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(20)
          .optional()
          .describe("How many sessions to return (default 5)."),
      }),
      annotations: readOnly,
    },
    async ({ exerciseId, limit }) => {
      try {
        const history = await getExerciseHistory(
          uid,
          exerciseId.trim(),
          limit ?? 5,
        );
        return textResult(history);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "start_scheduled_workout",
    {
      title: "Start a scheduled workout",
      description:
        "Only when explicitly asked to start now, start a dated planner entry by ID from list_scheduled_workouts. Keeps the planned date. Repeating the same start resumes its active session. Never switch or finish another workout automatically. Use schedule_workout for future plans.",
      inputSchema: z.strictObject({
        entryId: documentId.describe(
          "Planner entry ID, not a template or session ID.",
        ),
      }),
      annotations: { ...write, idempotentHint: true },
    },
    async ({ entryId }) => {
      try {
        const id = await startScheduledWorkout(uid, entryId);
        return textResult(await getSessionById(uid, id));
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "create_workout_session",
    {
      title: "Create workout session",
      description:
        'Log a new workout for the authenticated user. Defaults to a completed session ending now. Pass status: "in_progress" to start a workout with optional Maybe exercises.',
      inputSchema: z.object({
        ...commonSessionFields,
        exercises: z
          .array(exerciseInputSchema)
          .max(40)
          .optional()
          .describe(
            "Exercises performed, in order. Omit (or leave empty) for a session logged without details.",
          ),
      }),
      annotations: write,
    },
    async (input) => {
      try {
        const result = await createWorkoutSession(uid, input);
        if (result.kind === "unknown_exercise_ids") {
          return errorResult(
            `Unknown exerciseId(s): ${result.exerciseIds.join(", ")}. Use search_exercises to find valid ids.`,
          );
        }
        return textResult(result.session);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "update_workout_session",
    {
      title: "Update workout session",
      description:
        "Edit an existing workout session for the authenticated user. Only fields you provide are changed. " +
        "`exercises`, if provided, REPLACES the exercise list: anything you leave out is removed, so call " +
        "get_session first and include every exercise you want to keep. Matching exercises keep their section, " +
        "sets, alternates and note when those fields are omitted. Finishing an in-progress workout drops untouched " +
        "Maybes. To add one exercise, move one between Plan and Maybe, or log sets, use add_exercise, " +
        "update_exercise or add_sets instead.",
      inputSchema: z.object({
        sessionId: z.string().min(1).describe("Firestore session document id."),
        ...commonSessionFields,
        exercises: z
          .array(updateExerciseInputSchema)
          .max(40)
          .optional()
          .describe(
            "Full replacement exercise list. Keep repeated exercise IDs in their existing order.",
          ),
      }),
      annotations: writeDestructive,
    },
    async ({ sessionId, ...rest }) => {
      try {
        const result = await updateWorkoutSession(uid, sessionId.trim(), rest);
        if (result.kind === "not_found") {
          return errorResult(`Session not found: ${sessionId}`);
        }
        if (result.kind === "unknown_exercise_ids") {
          return errorResult(
            `Unknown exerciseId(s): ${result.exerciseIds.join(", ")}. Use search_exercises to find valid ids.`,
          );
        }
        return textResult(result.session);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "add_sets",
    {
      title: "Add sets",
      description:
        "Append sets to one exercise in an existing workout session — the safe way to log during a workout. " +
        "If the session already has the exercise, the sets are added after its existing sets; otherwise the " +
        "exercise is added at the end. Never changes or removes existing sets. Look up exerciseId with " +
        "search_exercises first. Note: if the workout is open in the app's active workout screen, the app's " +
        "next autosave can overwrite changes made here.",
      inputSchema: z.object({
        sessionId: z.string().min(1).describe("Firestore session document id."),
        exerciseId: exerciseInputSchema.shape.exerciseId,
        sets: z
          .array(setInputSchema)
          .min(1)
          .max(40)
          .describe(
            "Sets to append, in order. Only the fields relevant to the exercise's metric are kept.",
          ),
      }),
      annotations: write,
    },
    async ({ sessionId, exerciseId, sets }) => {
      try {
        const result = await addSetsToSession(
          uid,
          sessionId.trim(),
          exerciseId,
          sets,
        );
        if (result.kind === "not_found") {
          return errorResult(`Session not found: ${sessionId}`);
        }
        if (result.kind === "unknown_exercise_id") {
          return errorResult(
            `Unknown exerciseId: ${exerciseId}. Use search_exercises to find valid ids.`,
          );
        }
        if (result.kind === "too_many_exercises") {
          return errorResult(
            "This session already has 40 exercises, the maximum. Add the sets to an exercise already in it.",
          );
        }
        return textResult(result.session);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "add_exercise",
    {
      title: "Add exercise",
      description:
        "Add one exercise to the end of an existing workout session without touching the others, e.g. an " +
        "optional one in Maybe mid-workout. Fails if the session already has the exercise. Look up " +
        "exerciseId with search_exercises first. Note: if the workout is open in the app's active workout " +
        "screen, the app's next autosave can overwrite changes made here.",
      inputSchema: z.object({
        sessionId: z.string().min(1).describe("Firestore session document id."),
        ...exerciseInputSchema.shape,
        section: sectionSchema.optional(),
        sets: z
          .array(setInputSchema)
          .max(40)
          .optional()
          .describe("Sets, in order. Omit when nothing has been done yet."),
      }),
      annotations: write,
    },
    async ({ sessionId, sets, ...exercise }) => {
      try {
        const result = await addExerciseToSession(uid, sessionId.trim(), {
          ...exercise,
          sets: sets ?? [],
        });
        return result.ok
          ? textResult(result.session)
          : errorResult(result.error);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "update_exercise",
    {
      title: "Update exercise",
      description:
        "Move one exercise between Plan and Maybe, or change its note, in an existing workout session. Its " +
        "sets, alternates and everything else stay as they are. Get lineId from get_session. Note: if the " +
        "workout is open in the app's active workout screen, the app's next autosave can overwrite changes " +
        "made here.",
      inputSchema: z.object({
        sessionId: z.string().min(1).describe("Firestore session document id."),
        lineId: z
          .string()
          .min(1)
          .describe("The exercise's lineId in this session."),
        section: sectionSchema.optional(),
        note: z
          .string()
          .max(400)
          .optional()
          .describe("New note; an empty string removes it."),
      }),
      annotations: { ...write, idempotentHint: true },
    },
    async ({ sessionId, lineId, section, note }) => {
      try {
        const result = await updateExerciseInSession(
          uid,
          sessionId.trim(),
          lineId.trim(),
          { section, note },
        );
        return result.ok
          ? textResult(result.session)
          : errorResult(result.error);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  const plannerFields = {
    date: z.iso.date().describe("Local YYYY-MM-DD only, no time."),
    label: z.string().trim().min(1).max(NOTE_LIMITS.title),
    exerciseIds: z
      .array(z.string().trim().min(1).max(128))
      .min(1)
      .max(40)
      .optional(),
    planId: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .regex(/^[^/]+$/)
      .optional(),
  };
  server.registerTool(
    "schedule_workout",
    {
      title: "Schedule a workout",
      description:
        "Plan a workout on a local calendar day without starting or logging a session. Check list_scheduled_workouts first. Supply either exerciseIds from search_exercises or a saved or starter planId.",
      inputSchema: z.strictObject({
        idempotencyKey: z
          .string()
          .regex(/^[A-Za-z0-9_-]{1,128}$/)
          .describe("Unique per intended entry. Reuse unchanged on retries."),
        ...plannerFields,
      }),
      annotations: { ...write, idempotentHint: true },
    },
    async (input) => {
      try {
        return textResult(await scheduleWorkout(uid, input));
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "list_scheduled_workouts",
    {
      title: "List scheduled workouts",
      description:
        "List the user's planner between two days: what's planned, done or skipped, with the sessionId of " +
        'the workout that completed it. Use it to answer "what\'s planned this week?".',
      inputSchema: z.object({
        from: dateSchema.describe("First day, YYYY-MM-DD (inclusive)."),
        to: dateSchema.describe("Last day, YYYY-MM-DD (inclusive)."),
        status: z
          .enum(["planned", "completed", "skipped"])
          .optional()
          .describe("Only entries with this status. Omit for all."),
        includeUnscheduled: z
          .boolean()
          .optional()
          .describe("Also return planned workouts that have no day yet."),
      }),
      annotations: readOnly,
    },
    async (input) => {
      try {
        return textResult(await listScheduledWorkouts(uid, input));
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  const plannerTarget = {
    entryId: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .regex(/^[^/]+$/)
      .describe("Planner entry ID from list_scheduled_workouts."),
    revision: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .describe("Copy the revision from that same planner entry."),
  };
  server.registerTool(
    "update_scheduled_workout",
    {
      title: "Edit or reschedule a planned workout",
      description:
        "Use list_scheduled_workouts first. Change only supplied fields on an unstarted personal workout. Supply either planId or the complete exerciseIds list to replace exercises. Direct exercises unlink the template without changing it.",
      inputSchema: z.strictObject({
        ...plannerTarget,
        ...plannerFields,
        date: plannerFields.date.optional(),
        label: plannerFields.label.optional(),
      }),
      annotations: { ...writeDestructive, idempotentHint: true },
    },
    async (input) => {
      try {
        return textResult(await changeScheduledWorkout(uid, input));
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "cancel_scheduled_workout",
    {
      title: "Cancel a planned workout",
      description:
        "Remove one unstarted personal workout from the planner. Check list_scheduled_workouts and confirm the exact entry with the user. Leaves sessions and templates untouched.",
      inputSchema: z.strictObject({
        ...plannerTarget,
        confirm: z
          .literal(true)
          .describe("Only after the user explicitly confirms cancellation."),
      }),
      annotations: { ...writeDestructive, idempotentHint: true },
    },
    async ({ entryId, revision }) => {
      try {
        return textResult(
          await changeScheduledWorkout(uid, {
            entryId,
            revision,
            cancel: true,
          }),
        );
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "list_plans",
    {
      title: "List plans",
      description:
        "List the user's saved workout templates with their exercise names. Use get_plan for the details.",
      inputSchema: z.object({}),
      annotations: readOnly,
    },
    async () => {
      try {
        return textResult(await listPlans(uid));
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "get_plan",
    {
      title: "Get plan",
      description:
        "Fetch one workout template: its name and exercises, with section (plan or maybe), target sets, notes " +
        "and alternates. Accepts the planId on a session or scheduled workout, including starter-* ids.",
      inputSchema: z.object({
        planId: z.string().min(1).max(128).describe("Template id."),
      }),
      annotations: readOnly,
    },
    async ({ planId }) => {
      try {
        const plan = await getPlan(uid, planId.trim());
        return plan
          ? textResult(plan)
          : errorResult(`Plan not found: ${planId}`);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "log_daily_metric",
    {
      title: "Log daily metric",
      description:
        'Record a daily total for one day, e.g. "I walked 9k steps today". Saves the number as coming from ' +
        "the assistant and leaves any other source's number alone. If the user typed a number for that day " +
        "in the app, theirs still wins; the result says which value the app shows. Send the day's total, " +
        "not an amount to add.",
      inputSchema: z.object({
        date: z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/)
          .describe("The user's local calendar day, YYYY-MM-DD."),
        metric: z
          .enum(["steps"])
          .describe('Which metric. Only "steps" for now.'),
        value: z
          .number()
          .min(0)
          .max(100000)
          .describe("The day's total, e.g. 9000 steps."),
      }),
      annotations: { ...write, idempotentHint: true },
    },
    async (input) => {
      try {
        const result = await logDailyMetric(uid, input);
        return result.ok ? textResult(result) : errorResult(result.error);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "list_activities",
    {
      title: "List activities",
      description:
        "List the user's logged activities (walks, runs, bike rides, hikes, swims, sports and other " +
        "movement outside the gym), newest day first. Workouts are separate: use list_recent_sessions.",
      inputSchema: z.object({
        from: dateSchema
          .optional()
          .describe("First day, YYYY-MM-DD (inclusive)."),
        to: dateSchema.optional().describe("Last day, YYYY-MM-DD (inclusive)."),
        activityTypeId: z
          .string()
          .min(1)
          .max(64)
          .optional()
          .describe('Only this type, e.g. "walk".'),
        limit: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("How many to return (default 20)."),
      }),
      annotations: readOnly,
    },
    async (input) => {
      try {
        return textResult(await listActivities(uid, input));
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "get_activity",
    {
      title: "Get activity",
      description: "Fetch one logged activity by id.",
      inputSchema: z.object({
        activityId: z.string().min(1).describe("Activity id."),
      }),
      annotations: readOnly,
    },
    async ({ activityId }) => {
      try {
        const activity = await getActivityById(uid, activityId.trim());
        return activity
          ? textResult(activity)
          : errorResult(`Activity not found: ${activityId}`);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "log_activity",
    {
      title: "Log activity",
      description:
        'Log movement outside the gym, e.g. "I walked the dog for 40 minutes" or "played tennis tonight". ' +
        "It counts toward the user's streak and week like a workout. For gym workouts with exercises and " +
        "sets, use create_workout_session instead.",
      inputSchema: z.object({
        activityTypeId: activityTypeSchema,
        activityDate: dateSchema.describe(
          "The user's local calendar day, YYYY-MM-DD.",
        ),
        ...activityDetailFields,
      }),
      annotations: write,
    },
    async (input) => {
      try {
        const result = await logActivity(uid, input);
        return result.ok
          ? textResult(result.activity)
          : errorResult(result.error);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "update_activity",
    {
      title: "Update activity",
      description:
        "Edit a logged activity. Only fields you send change; send null to clear an optional field. Get " +
        "activityId from list_activities.",
      inputSchema: z.object({
        activityId: z.string().min(1).describe("Activity id."),
        activityTypeId: activityTypeSchema.optional(),
        activityDate: dateSchema
          .optional()
          .describe("The user's local calendar day, YYYY-MM-DD."),
        ...activityDetailFields,
      }),
      annotations: { ...write, idempotentHint: true },
    },
    async ({ activityId, ...input }) => {
      try {
        const result = await updateActivity(uid, activityId.trim(), input);
        return result.ok
          ? textResult(result.activity)
          : errorResult(result.error);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  server.registerTool(
    "delete_activity",
    {
      title: "Delete activity",
      description:
        "Permanently delete one logged activity. Confirm with the user first, naming the activity's type and " +
        "day. The result holds what was deleted, so it can be logged again with log_activity if needed.",
      inputSchema: z.object({
        activityId: z.string().min(1).describe("Activity id."),
      }),
      annotations: { ...writeDestructive, idempotentHint: true },
    },
    async ({ activityId }) => {
      try {
        const result = await deleteActivity(uid, activityId.trim());
        return result.ok ? textResult(result) : errorResult(result.error);
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );

  return server;
}
