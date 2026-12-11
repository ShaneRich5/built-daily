import { randomUUID } from "node:crypto";
import { getCatalogExerciseById } from "@/lib/exercise-catalog";
import type { LineSection } from "@/lib/line-grouping";
import { setLogHasValues } from "@/lib/workout-session-mapper";
import {
  NOTE_LIMITS,
  type SessionLine,
  type SetLog,
} from "@/lib/workout-types";

/** Per-set fields an MCP caller can supply (already numeric — no UI string parsing). */
export type McpSetInput = {
  weight?: number;
  reps?: number;
  durationSec?: number;
  distanceMiles?: number;
  paceMph?: number;
  inclinePercent?: number;
  resistanceLevel?: number;
  note?: string;
  /** Omit for logged sets; false for a target that hasn't been done yet. */
  done?: boolean;
};

/** One exercise line an MCP caller can supply. */
export type McpExerciseInput = {
  exerciseId: string;
  note?: string;
  /** Omitted means Plan for a new exercise, unchanged for one already there. */
  section?: LineSection;
  /** Omit on update to keep the existing sets. */
  sets?: McpSetInput[];
};

/** The session's current lines, so a rewrite can keep what the caller didn't send. */
export type ExistingSessionLines = {
  lines: SessionLine[];
  exerciseNotesByLineId: Record<string, string> | null;
};

function trimToNull(raw: string | undefined, max: number): string | null {
  if (!raw) return null;
  const t = raw.trim().slice(0, max);
  return t.length > 0 ? t : null;
}

function num(v: number | undefined): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function setInputToSetLog(
  input: McpSetInput,
  metric: SessionLine["metric"],
): SetLog {
  const set = setFieldsForMetric(input, metric);
  return input.done === undefined ? set : { ...set, done: input.done };
}

/** Zero out fields that don't apply to this exercise's metric — mirrors uiSetRowToSetLog. */
function setFieldsForMetric(
  input: McpSetInput,
  metric: SessionLine["metric"],
): SetLog {
  const note = trimToNull(input.note, NOTE_LIMITS.setNote);
  switch (metric) {
    case "weight_reps":
      return {
        weight: num(input.weight),
        reps: num(input.reps),
        durationSec: null,
        timedSetSec: null,
        paceMph: null,
        inclinePercent: null,
        resistanceLevel: null,
        distanceMiles: null,
        note,
      };
    case "bodyweight_reps":
      return {
        weight: null,
        reps: num(input.reps),
        durationSec: null,
        timedSetSec: null,
        paceMph: null,
        inclinePercent: null,
        resistanceLevel: null,
        distanceMiles: null,
        note,
      };
    case "duration":
      return {
        weight: null,
        reps: null,
        durationSec: num(input.durationSec),
        timedSetSec: null,
        paceMph: null,
        inclinePercent: null,
        resistanceLevel: null,
        distanceMiles: null,
        note,
      };
    case "cardio":
      return {
        weight: null,
        reps: null,
        durationSec: num(input.durationSec),
        timedSetSec: null,
        paceMph: num(input.paceMph),
        inclinePercent: num(input.inclinePercent),
        resistanceLevel: num(input.resistanceLevel),
        distanceMiles: num(input.distanceMiles),
        note,
      };
    default: {
      const _exhaustive: never = metric;
      return _exhaustive;
    }
  }
}

export type BuildSessionLinesResult = {
  lines: SessionLine[];
  exerciseNotesByLineId: Record<string, string> | null;
  /** exerciseIds that don't exist in the catalog — build stops (returns no lines) if any. */
  unknownExerciseIds: string[];
};

const MEASUREMENTS = [
  "weight",
  "reps",
  "durationSec",
  "paceMph",
  "inclinePercent",
  "resistanceLevel",
  "distanceMiles",
] as const satisfies ReadonlyArray<keyof SetLog>;

/**
 * A set sent back with the same numbers is the same set: keep its done flag,
 * timer and note unless the caller sent new ones.
 */
function mergeSet(
  input: McpSetInput,
  metric: SessionLine["metric"],
  existing: SetLog | undefined,
): SetLog {
  const next = setInputToSetLog(input, metric);
  const unchanged =
    existing !== undefined &&
    MEASUREMENTS.every((key) => (existing[key] ?? null) === next[key]);
  if (!unchanged) return next;
  return {
    ...existing,
    ...(input.note !== undefined ? { note: next.note } : {}),
    ...(input.done !== undefined ? { done: input.done } : {}),
  };
}

/** Set a line's section the way the app stores it: "maybe", or no field at all for Plan. */
export function withSection(
  line: SessionLine,
  section: LineSection,
): SessionLine {
  const next = { ...line };
  delete next.section;
  if (section === "maybe") next.section = "maybe";
  return next;
}

/**
 * Resolve MCP exercise input into Firestore-ready session lines. With
 * `existing`, an exercise already in the session keeps its line id, section,
 * alternates and note unless the caller sends new ones.
 */
export function buildSessionLines(
  exercises: McpExerciseInput[],
  existing?: ExistingSessionLines,
): BuildSessionLinesResult {
  const unclaimed = [...(existing?.lines ?? [])];
  const unknownExerciseIds: string[] = [];
  const lines: SessionLine[] = [];
  const exerciseNotesByLineId: Record<string, string> = {};

  for (const ex of exercises) {
    const matchIndex = unclaimed.findIndex(
      (line) => line.exerciseId === ex.exerciseId,
    );
    const match =
      matchIndex >= 0 ? unclaimed.splice(matchIndex, 1)[0] : undefined;
    let base = match;
    if (!base) {
      const catalog = getCatalogExerciseById(ex.exerciseId);
      if (!catalog) {
        unknownExerciseIds.push(ex.exerciseId);
        continue;
      }
      base = {
        lineId: randomUUID(),
        exerciseId: catalog.id,
        nameSnapshot: catalog.name,
        metric: catalog.metric,
        sets: [],
      };
    }

    const { metric } = base;
    const sets = ex.sets
      ? ex.sets.map((set, i) => mergeSet(set, metric, base.sets?.[i]))
      : (base.sets ?? []);
    lines.push(
      withSection({ ...base, sets }, ex.section ?? base.section ?? "plan"),
    );

    const note =
      ex.note === undefined
        ? (existing?.exerciseNotesByLineId?.[base.lineId] ?? null)
        : trimToNull(ex.note, NOTE_LIMITS.exerciseNote);
    if (note) exerciseNotesByLineId[base.lineId] = note;
  }

  if (unknownExerciseIds.length > 0) {
    return { lines: [], exerciseNotesByLineId: null, unknownExerciseIds };
  }
  return {
    lines,
    exerciseNotesByLineId: notesOrNull(exerciseNotesByLineId),
    unknownExerciseIds: [],
  };
}

function notesOrNull(
  notes: Record<string, string>,
): Record<string, string> | null {
  return Object.keys(notes).length > 0 ? notes : null;
}

function isUntouchedMaybeLine(line: SessionLine): boolean {
  return (
    line.section === "maybe" &&
    !line.sets.some((set) => set.done || setLogHasValues(set))
  );
}

/** What a finished workout keeps: everything but maybes nobody started (same as the app's Finish). */
export function dropUntouchedMaybes(
  session: ExistingSessionLines,
): ExistingSessionLines {
  const lines = session.lines.filter((line) => !isUntouchedMaybeLine(line));
  if (lines.length === session.lines.length) return session;
  const kept = new Set(lines.map((line) => line.lineId));
  return {
    lines,
    exerciseNotesByLineId: notesOrNull(
      Object.fromEntries(
        Object.entries(session.exerciseNotesByLineId ?? {}).filter(([lineId]) =>
          kept.has(lineId),
        ),
      ),
    ),
  };
}

/** Recompute denormalized counts — mirrors normalizeSessionForWrite. */
export function deriveSessionCounts(lines: SessionLine[]): {
  exerciseCount: number;
  setCount: number;
  previewExerciseNames: string[];
} {
  return {
    exerciseCount: lines.length,
    setCount: lines.reduce((acc, l) => acc + l.sets.length, 0),
    previewExerciseNames: lines.slice(0, 3).map((l) => l.nameSnapshot),
  };
}
