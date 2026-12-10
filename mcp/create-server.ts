import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { filterCatalogExercises } from "../lib/exercise-catalog";
import { getExerciseHistory } from "./exercise-history";
import {
  createWorkoutSession,
  getSessionById,
  listRecentSessions,
  updateWorkoutSession,
} from "./firestore";
import { addSetsToSession } from "./add-sets";
import { logDailyMetric } from "./daily-metrics";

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

const exerciseInputSchema = z.object({
  exerciseId: z
    .string()
    .min(1)
    .describe("Catalog exercise ID from search_exercises."),
  note: z.string().max(400).optional().describe("Note for this exercise."),
  section: z
    .enum(["plan", "maybe"])
    .optional()
    .describe(
      "Exercise group. Defaults to Plan for new exercises. On update, omission keeps the existing group.",
    ),
  sets: z
    .array(setInputSchema)
    .max(40)
    .describe(
      "Sets performed, in order. Only the fields relevant to the exercise's metric are kept (e.g. weight+reps for weight_reps, duration+pace for cardio).",
    ),
});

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
        "List the most recent workout sessions for the authenticated user. By default includes " +
        'unfinished (in_progress) sessions first, then completed ones. Check each row\'s "status".',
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
          .describe(
            'Which sessions to include. Defaults to "all" (in-progress first, then completed).',
          ),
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
    "get_session",
    {
      title: "Get session",
      description:
        "Fetch one workout session by id for the authenticated user, including exercises and sets.",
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
        "Edit an existing workout session for the authenticated user. " +
        "If provided, exercises replaces the full exercise list. Call get_session first and include every exercise you want to keep. " +
        "Matching exercises keep their section and sets when those fields are omitted. Finishing an in-progress workout drops untouched Maybes.",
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

  return server;
}
