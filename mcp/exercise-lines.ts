import { getAdminFirestore } from "@/lib/firebase-admin";
import type { LineSection } from "@/lib/line-grouping";
import { syncWorkoutSignalsForUser } from "@/lib/workout-signals-admin";
import { NOTE_LIMITS, type SessionLine } from "@/lib/workout-types";
import { getSessionById } from "./firestore";
import {
  buildSessionLines,
  deriveSessionCounts,
  withSection,
  type ExistingSessionLines,
  type McpExerciseInput,
} from "./session-writer";

/** Matches the `lines.size() <= 40` limit in firestore.rules. */
const MAX_LINES = 40;

type LineEdit =
  { ok: true; content: ExistingSessionLines } | { ok: false; error: string };

export type ExerciseLineResult =
  { ok: true; session: Record<string, unknown> } | { ok: false; error: string };

/** Add one exercise at the end of the list. Says no to a repeat, so a retry can't add it twice. */
export function addLine(
  content: ExistingSessionLines,
  input: McpExerciseInput,
): LineEdit {
  const already = content.lines.find(
    (line) => line.exerciseId === input.exerciseId,
  );
  if (already) {
    return {
      ok: false,
      error: `${already.nameSnapshot} is already in this session (lineId ${already.lineId}). Use add_sets to log more sets, or update_exercise to move it between Plan and Maybe.`,
    };
  }
  if (content.lines.length >= MAX_LINES) {
    return {
      ok: false,
      error: "This session already has 40 exercises, the maximum.",
    };
  }
  const built = buildSessionLines([input]);
  if (built.unknownExerciseIds.length > 0) {
    return {
      ok: false,
      error: `Unknown exerciseId: ${input.exerciseId}. Use search_exercises to find valid ids.`,
    };
  }
  const notes = {
    ...content.exerciseNotesByLineId,
    ...built.exerciseNotesByLineId,
  };
  return {
    ok: true,
    content: {
      lines: [...content.lines, ...built.lines],
      exerciseNotesByLineId: Object.keys(notes).length > 0 ? notes : null,
    },
  };
}

/** Change one line's section or note. Its sets, alternates and position stay as they are. */
export function patchLine(
  content: ExistingSessionLines,
  lineId: string,
  patch: { section?: LineSection; note?: string },
): LineEdit {
  if (!content.lines.some((line) => line.lineId === lineId)) {
    return {
      ok: false,
      error: `No exercise with lineId ${lineId} in this session. Get line ids from get_session.`,
    };
  }
  const { section, note } = patch;
  const lines: SessionLine[] = section
    ? content.lines.map((line) =>
        line.lineId === lineId ? withSection(line, section) : line,
      )
    : content.lines;
  const notes = { ...content.exerciseNotesByLineId };
  if (note !== undefined) {
    const trimmed = note.trim().slice(0, NOTE_LIMITS.exerciseNote);
    if (trimmed) notes[lineId] = trimmed;
    else delete notes[lineId];
  }
  return {
    ok: true,
    content: {
      lines,
      exerciseNotesByLineId: Object.keys(notes).length > 0 ? notes : null,
    },
  };
}

/** Read, edit and write a session's lines in one transaction, so quick calls can't undo each other. */
async function editLines(
  uid: string,
  sessionId: string,
  edit: (content: ExistingSessionLines) => LineEdit,
): Promise<ExerciseLineResult> {
  const firestore = getAdminFirestore();
  const ref = firestore
    .collection("users")
    .doc(uid)
    .collection("sessions")
    .doc(sessionId);

  const outcome = await firestore.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) {
      return { ok: false, error: `Session not found: ${sessionId}` } as const;
    }
    const data = snap.data() as Record<string, unknown>;
    const result = edit({
      lines: Array.isArray(data.lines) ? (data.lines as SessionLine[]) : [],
      exerciseNotesByLineId: (data.exerciseNotesByLineId ?? null) as Record<
        string,
        string
      > | null,
    });
    if (!result.ok) return result;
    tx.update(ref, {
      ...result.content,
      ...deriveSessionCounts(result.content.lines),
    });
    return { ok: true, wasCompleted: data.status === "completed" } as const;
  });

  if (!outcome.ok) return outcome;
  if (outcome.wasCompleted) await syncWorkoutSignalsForUser(uid);
  const session = await getSessionById(uid, sessionId);
  return { ok: true, session: session! };
}

export function addExerciseToSession(
  uid: string,
  sessionId: string,
  input: McpExerciseInput,
): Promise<ExerciseLineResult> {
  return editLines(uid, sessionId, (content) => addLine(content, input));
}

export function updateExerciseInSession(
  uid: string,
  sessionId: string,
  lineId: string,
  patch: { section?: LineSection; note?: string },
): Promise<ExerciseLineResult> {
  return editLines(uid, sessionId, (content) =>
    patchLine(content, lineId, patch),
  );
}
