/**
 * Leftovers: what you didn't get to when you finish, whole exercises or the
 * last few sets of one. Each goes to a day you pick, to Unscheduled, or away.
 * The finished workout keeps everything it has; leftovers are copies. Pure
 * helpers; the planner reads and writes live behind `LeftoverPlanner`.
 */
import { addDaysToDateKey } from "@/lib/calendar-views";
import { canonicalExerciseId } from "@/lib/exercise-catalog";
import { alternateFromExercise } from "@/lib/line-grouping";
import { dateFromLocalDateKey } from "@/lib/workout-date";
import type { PlanLine } from "@/lib/workout-types";
import {
  exerciseProgress,
  type SessionExercise,
} from "@/features/workout-session/session-model";

export type LeftoverChoice = "next" | "later" | "drop";

/** An open planned workout leftovers can be added to. */
export type PlannedDay = {
  entryId: string;
  label: string;
  dateKey: string;
  planId: string | null;
  exerciseIds: string[];
};

/** Where "Next time" points: a workout already planned, or a new one on a day. */
export type LeftoverDestination =
  { kind: "planned"; day: PlannedDay } | { kind: "day"; dateKey: string };

/** What Finish writes to the planner. */
export type LeftoverPlan = {
  destination: LeftoverDestination;
  /** Work for `destination`. */
  nextLines: PlanLine[];
  /** Work for one Unscheduled entry. */
  laterLines: PlanLine[];
  /** Name for any new entry. */
  label: string;
  /** When the workout started. Names the new entries, so a retry reuses them. */
  startedAtMs: number;
};

/** Planner access for the finish sheet; absent when nothing can be saved (signed out, editing). */
export type LeftoverPlanner = {
  /** Open planned workouts after `todayKey`, soonest first. */
  listUpcoming: (todayKey: string) => Promise<PlannedDay[]>;
  /** Safe to run again with the same plan. */
  save: (plan: LeftoverPlan) => Promise<void>;
};

/** Exercises with nothing logged, plan and maybe alike, in workout order. */
export function untouchedExercises(
  exercises: SessionExercise[],
): SessionExercise[] {
  return exercises.filter(
    (item) => exerciseProgress(item.sets) === "not_started",
  );
}

/**
 * Sets still to do: all of them when nothing was logged, otherwise the ones
 * not checked off. Numbers typed with no set checked at all count as logged.
 */
export function setsLeft(item: SessionExercise): number {
  if (exerciseProgress(item.sets) === "not_started")
    return Math.max(1, item.sets.length);
  const open = item.sets.filter((set) => !set.done).length;
  return open < item.sets.length ? open : 0;
}

export function leftoverExercises(
  exercises: SessionExercise[],
): SessionExercise[] {
  return exercises.filter((item) => setsLeft(item) > 0);
}

/** Maybes default to Drop (never missed). Plan work carries over: next time if the template is planned again. */
export function defaultLeftoverChoice(
  item: SessionExercise,
  hasNext: boolean,
): LeftoverChoice {
  if (item.section === "maybe") return "drop";
  return hasNext ? "next" : "later";
}

/** The next time this template is planned, otherwise a new workout tomorrow. */
export function defaultDestination(
  upcoming: PlannedDay[],
  planId: string | null,
  todayKey: string,
): LeftoverDestination {
  const day = planId
    ? upcoming.find((candidate) => candidate.planId === planId)
    : undefined;
  return day
    ? { kind: "planned", day }
    : { kind: "day", dateKey: addDaysToDateKey(todayKey, 1) };
}

/** True when the chosen planned workout already has this exercise, so there's nothing to add. */
export function alreadyPlanned(
  exerciseId: string,
  destination: LeftoverDestination,
): boolean {
  return (
    destination.kind === "planned" &&
    destination.day.exerciseIds
      .map(canonicalExerciseId)
      .includes(canonicalExerciseId(exerciseId))
  );
}

function lineFromLeftover(item: SessionExercise): PlanLine {
  const line: PlanLine = {
    lineId: item.lineId,
    exerciseId: item.exercise.id,
    nameSnapshot: item.exercise.name,
    metric: item.exercise.metric,
    targetSets: setsLeft(item),
    notes: item.note.trim() || null,
  };
  if (item.section === "maybe") line.section = "maybe";
  if (item.alternates.length > 0)
    line.alternates = item.alternates.map(alternateFromExercise);
  return line;
}

/** One line per exercise: the same exercise left over twice adds its sets up. */
function linesFrom(items: SessionExercise[]): PlanLine[] {
  const byId = new Map<string, PlanLine>();
  for (const item of items) {
    const line = lineFromLeftover(item);
    const same = byId.get(line.exerciseId);
    if (same) same.targetSets = (same.targetSets ?? 0) + (line.targetSets ?? 0);
    else byId.set(line.exerciseId, line);
  }
  return [...byId.values()];
}

export function buildLeftoverPlan(
  items: SessionExercise[],
  choices: Record<string, LeftoverChoice>,
  destination: LeftoverDestination,
  workout: { title: string; startedAtMs: number },
): LeftoverPlan {
  const chosen = (choice: LeftoverChoice) =>
    items.filter((item) => choices[item.lineId] === choice);
  return {
    destination,
    nextLines: linesFrom(
      chosen("next").filter(
        (item) => !alreadyPlanned(item.exercise.id, destination),
      ),
    ),
    laterLines: linesFrom(chosen("later")),
    label: `Leftovers from ${workout.title}`,
    startedAtMs: workout.startedAtMs,
  };
}

/** "Mon, Nov 16" */
export function plannedDayLabel(dateKey: string): string {
  const date = dateFromLocalDateKey(dateKey);
  if (!date) return dateKey;
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date);
}

/** "Push day on Mon, Nov 16" or "a new workout on Mon, Nov 16" */
export function destinationLabel(destination: LeftoverDestination): string {
  return destination.kind === "planned"
    ? `${destination.day.label} on ${plannedDayLabel(destination.day.dateKey)}`
    : `a new workout on ${plannedDayLabel(destination.dateKey)}`;
}

/** "2 exercises added to Push day on Mon, Nov 16. 1 exercise added to Unscheduled." Empty when nothing moved. */
export function leftoverSummary(plan: LeftoverPlan): string {
  const count = (n: number) => `${n} ${n === 1 ? "exercise" : "exercises"}`;
  const parts: string[] = [];
  if (plan.nextLines.length > 0)
    parts.push(
      `${count(plan.nextLines.length)} added to ${destinationLabel(plan.destination)}.`,
    );
  if (plan.laterLines.length > 0)
    parts.push(`${count(plan.laterLines.length)} added to Unscheduled.`);
  return parts.join(" ");
}
