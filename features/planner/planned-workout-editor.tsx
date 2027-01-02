"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import { savePlannedWorkoutLines } from "@/lib/planner-repository";
import { uniqueExerciseLines } from "@/lib/planned-workout-lines";
import { NOTE_LIMITS, type PlanLine } from "@/lib/workout-types";
import { orderBySection, sectionOf } from "@/features/templates/template-model";
import { WorkoutLinesEditor } from "@/features/templates/workout-lines-editor";

type PlannedWorkoutEditorProps = {
  entryId: string;
  /** "Tomorrow · Sat, Jan 2" or "Unscheduled". */
  when: string;
  initialLabel: string;
  initialLines: PlanLine[];
  /** The template it was planned from, when there is one. */
  templateName: string | null;
};

/** Edit one planned workout. Its template and other planned days stay as they are. */
export function PlannedWorkoutEditor({
  entryId,
  when,
  initialLabel,
  initialLines,
  templateName,
}: PlannedWorkoutEditorProps) {
  const router = useRouter();
  const [saved] = useState(() => ({
    label: initialLabel,
    lines: orderBySection(initialLines),
  }));
  const [label, setLabel] = useState(saved.label);
  const [lines, setLines] = useState(saved.lines);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = JSON.stringify({ label, lines }) !== JSON.stringify(saved);
  const hasPlan = lines.some((line) => sectionOf(line) === "plan");

  const save = async () => {
    if (!label.trim() || !hasPlan) {
      setError(
        label.trim()
          ? "Keep at least one exercise in the plan."
          : "Give this workout a name.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (!(await savePlannedWorkoutLines(entryId, { label, lines })))
        throw new Error("save");
      router.push("/planner");
    } catch {
      setError(
        "Couldn’t save. Check your connection, and that this workout is still planned.",
      );
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4 pb-[calc(5rem+var(--bottom-nav-height,0px))]">
      <header className="flex items-center justify-between">
        <Link
          href="/planner"
          aria-label="Back to planner"
          className="-ml-2.5 inline-flex size-11 items-center justify-center rounded-lg text-zinc-900 hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-zinc-900"
          onClick={(e) => {
            if (dirty && !window.confirm("Leave without saving your changes?"))
              e.preventDefault();
          }}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <h1 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">
          Edit planned workout
        </h1>
        <span className="size-11" aria-hidden />
      </header>

      <div className="rounded-xl border border-orange-300 bg-orange-50 px-3 py-2.5 dark:border-orange-400/50 dark:bg-orange-950/30">
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
          {when}
        </p>
        <p className="mt-0.5 text-[13px] text-zinc-700 dark:text-zinc-300">
          {templateName
            ? `Changes here are for this workout only. Your ${templateName} template stays the same.`
            : "Changes here are for this workout only."}
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="planned-workout-name"
          className="text-xs font-medium tracking-wide text-zinc-500 uppercase dark:text-zinc-400"
        >
          Name
        </label>
        <input
          id="planned-workout-name"
          value={label}
          maxLength={NOTE_LIMITS.title}
          onChange={(e) => setLabel(e.target.value)}
          className="h-12 rounded-xl border border-zinc-200 bg-white px-3 text-[17px] font-semibold text-zinc-900 outline-none focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
        />
      </div>

      <WorkoutLinesEditor
        lines={lines}
        onChange={(next) => {
          setLines(uniqueExerciseLines(next));
          setError(null);
        }}
        removeFrom="this workout"
      />

      <div className="fixed inset-x-0 bottom-[var(--bottom-nav-height,0px)] z-40 border-t border-zinc-200 bg-zinc-50/95 px-3 pt-2 pb-3 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95">
        {error ? (
          <p
            role="alert"
            className="mx-auto mb-2 max-w-2xl text-center text-xs text-red-700 dark:text-red-400"
          >
            {error}
          </p>
        ) : null}
        <div className="mx-auto flex w-full max-w-2xl sm:px-2">
          <button
            type="button"
            disabled={busy || !dirty}
            onClick={() => void save()}
            className="h-11 min-w-0 flex-1 rounded-lg bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-600"
          >
            {busy ? "Saving…" : "Save this workout"}
          </button>
        </div>
      </div>
    </div>
  );
}
