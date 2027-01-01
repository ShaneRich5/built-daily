"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import type { CatalogExercise } from "@/lib/exercise-catalog";
import type { LineSection } from "@/lib/line-grouping";
import { getRecentCompletedSessions } from "@/lib/workout-session-repository";
import { NOTE_LIMITS, type PlanLine } from "@/lib/workout-types";
import { useFavoriteExercises } from "@/features/favorites/use-favorite-exercises";
import {
  customExercisesFromSessions,
  recentExercises,
} from "@/features/workout-session/exercise-suggestions";
import { ExerciseSearchSheet } from "@/features/workout-session/exercise-search-sheet";
import { TemplateLineRow } from "@/features/templates/template-line-row";
import {
  addAlternate,
  clampTargetSets,
  lineFromExercise,
  MAX_TEMPLATE_LINES,
  moveLineInSection,
  orderBySection,
  removeAlternate,
  sectionOf,
  setLineSection,
} from "@/features/templates/template-model";

function lastName(lines: PlanLine[]): string | null {
  return lines[lines.length - 1]?.nameSnapshot ?? null;
}

/** What the search sheet is picking for: exercises for a section, or one alternate for a line. */
type SearchTarget =
  { kind: "add"; section: LineSection } | { kind: "alternate"; lineId: string };

const sectionLabel = "text-xs font-medium tracking-wide uppercase";
const addButton =
  "flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed border-zinc-300 text-sm font-semibold text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900";

type WorkoutLinesEditorProps = {
  /** Plan lines first, then maybes. */
  lines: PlanLine[];
  onChange: (lines: PlanLine[]) => void;
  /** Ends the remove prompt: "this template", "this workout". */
  removeFrom: string;
};

/**
 * The exercises of a template or of one planned day: the Plan (with alternates
 * per exercise), Maybes, and the search sheet that adds to them.
 */
export function WorkoutLinesEditor({
  lines,
  onChange,
  removeFrom,
}: WorkoutLinesEditorProps) {
  const favorites = useFavoriteExercises();
  const [searchFor, setSearchFor] = useState<SearchTarget | null>(null);
  const [searchKey, setSearchKey] = useState(0);
  const [recent, setRecent] = useState<CatalogExercise[]>([]);
  const [pastCustom, setPastCustom] = useState<CatalogExercise[]>([]);

  const planLines = lines.filter((line) => sectionOf(line) === "plan");
  const maybeLines = lines.filter((line) => sectionOf(line) === "maybe");
  const atLimit = lines.length >= MAX_TEMPLATE_LINES;
  const alternateLine =
    searchFor?.kind === "alternate"
      ? lines.find((line) => line.lineId === searchFor.lineId)
      : undefined;

  // "Recent" in the search sheet: exercises from your last workouts.
  useEffect(() => {
    let cancelled = false;
    void getRecentCompletedSessions(30)
      .catch(() => [])
      .then((sessions) => {
        if (cancelled) return;
        setRecent(recentExercises(sessions));
        setPastCustom(customExercisesFromSessions(sessions));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const updateLine = (lineId: string, patch: Partial<PlanLine>) =>
    onChange(
      lines.map((line) =>
        line.lineId === lineId ? { ...line, ...patch } : line,
      ),
    );

  const openSearch = (target: SearchTarget) => {
    setSearchKey((k) => k + 1);
    setSearchFor(target);
  };

  const addExercises = (picked: CatalogExercise[]) => {
    const section = searchFor?.kind === "add" ? searchFor.section : "plan";
    const added = picked.map((exercise) => lineFromExercise(exercise, section));
    onChange(orderBySection([...lines, ...added]).slice(0, MAX_TEMPLATE_LINES));
    setSearchFor(null);
  };

  const pickAlternate = (exercise: CatalogExercise) => {
    if (alternateLine)
      updateLine(alternateLine.lineId, addAlternate(alternateLine, exercise));
    setSearchFor(null);
  };

  const removeLine = (line: PlanLine) => {
    if (!window.confirm(`Remove ${line.nameSnapshot} from ${removeFrom}?`))
      return;
    onChange(lines.filter((l) => l.lineId !== line.lineId));
  };

  const renderRow = (line: PlanLine, index: number, sectionSize: number) => (
    <TemplateLineRow
      line={line}
      position={index + 1}
      isFirst={index === 0}
      isLast={index === sectionSize - 1}
      onTargetSetsChange={(n) =>
        updateLine(line.lineId, { targetSets: clampTargetSets(n) })
      }
      onNoteChange={(notes) =>
        updateLine(line.lineId, {
          notes: notes.slice(0, NOTE_LIMITS.exerciseNote) || null,
        })
      }
      onMove={(delta) => onChange(moveLineInSection(lines, line.lineId, delta))}
      onToggleSection={() =>
        onChange(
          setLineSection(
            lines,
            line.lineId,
            sectionOf(line) === "plan" ? "maybe" : "plan",
          ),
        )
      }
      onAddAlternate={() =>
        openSearch({ kind: "alternate", lineId: line.lineId })
      }
      onRemoveAlternate={(exerciseId) =>
        onChange(
          lines.map((l) =>
            l.lineId === line.lineId ? removeAlternate(l, exerciseId) : l,
          ),
        )
      }
      onRemove={() => removeLine(line)}
    />
  );

  return (
    <>
      {lines.length > 0 ? (
        <p className="text-[13px] text-zinc-500 dark:text-zinc-400">
          Move an exercise between Plan and Maybe from its menu. Alternates show
          as quick swaps in the workout.
        </p>
      ) : null}

      <section
        aria-labelledby="template-plan-heading"
        className="flex flex-col gap-2"
      >
        <div className="flex items-baseline justify-between">
          <h2
            id="template-plan-heading"
            className={`${sectionLabel} text-zinc-900 dark:text-zinc-50`}
          >
            Plan
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            {planLines.length}{" "}
            {planLines.length === 1 ? "exercise" : "exercises"}
          </p>
        </div>
        {planLines.length > 0 ? (
          <ol className="flex flex-col gap-2">
            {planLines.map((line, index) => (
              <li key={line.lineId}>
                {renderRow(line, index, planLines.length)}
              </li>
            ))}
          </ol>
        ) : null}
      </section>

      {maybeLines.length > 0 ? (
        <section
          aria-labelledby="template-maybe-heading"
          className="flex flex-col gap-2 rounded-2xl border-[1.5px] border-dashed border-zinc-300 bg-zinc-100 p-3 dark:border-zinc-700 dark:bg-zinc-900/60"
        >
          <div>
            <h2
              id="template-maybe-heading"
              className={`${sectionLabel} text-zinc-900 dark:text-zinc-50`}
            >
              Maybe
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
              Shows in the workout, collapsed. Never counted as missed.
            </p>
          </div>
          <ol className="flex flex-col gap-2">
            {maybeLines.map((line, index) => (
              <li key={line.lineId}>
                {renderRow(line, index, maybeLines.length)}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <div className="flex gap-2">
        <button
          type="button"
          disabled={atLimit}
          onClick={() => openSearch({ kind: "add", section: "plan" })}
          className={addButton}
        >
          <Plus className="size-4" aria-hidden />
          {planLines.length > 0 ? "Add to plan" : "Add exercises"}
        </button>
        {planLines.length > 0 ? (
          <button
            type="button"
            disabled={atLimit}
            onClick={() => openSearch({ kind: "add", section: "maybe" })}
            className={addButton}
          >
            <Plus className="size-4" aria-hidden />
            Add a maybe
          </button>
        ) : null}
      </div>

      <ExerciseSearchSheet
        key={searchKey}
        open={searchFor !== null}
        onOpenChange={(open) => {
          if (!open) setSearchFor(null);
        }}
        mode={
          alternateLine
            ? { kind: "alternate", forName: alternateLine.nameSnapshot }
            : {
                kind: "add",
                afterName: lastName(
                  searchFor?.kind === "add" && searchFor.section === "maybe"
                    ? maybeLines
                    : planLines,
                ),
                room: MAX_TEMPLATE_LINES - lines.length,
              }
        }
        suggested={recent}
        recent={recent}
        favorites={favorites}
        pastCustom={pastCustom}
        onAdd={addExercises}
        onReplace={pickAlternate}
      />
    </>
  );
}
