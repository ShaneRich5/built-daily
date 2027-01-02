"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ArrowLeft, MoreHorizontal, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { buildWorkoutHref } from "@/lib/planner-list-items";
import {
  createWorkoutPlan,
  deleteWorkoutPlan,
  updateWorkoutPlan,
} from "@/lib/workout-plan-repository";
import {
  NOTE_LIMITS,
  type PlanLine,
  type WorkoutPlanDoc,
} from "@/lib/workout-types";
import {
  orderBySection,
  sectionOf,
  templateDoc,
} from "@/features/templates/template-model";
import { WorkoutLinesEditor } from "@/features/templates/workout-lines-editor";

type TemplateEditorProps = {
  planId: string | null;
  initialPlan: WorkoutPlanDoc | null;
};

const iconButton =
  "inline-flex size-11 items-center justify-center rounded-lg text-zinc-900 hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-zinc-900";

/**
 * Build or edit a reusable workout: a name, the Plan (with alternates per
 * exercise), and Maybes for when there's time. Lines stay ordered Plan first.
 */
export function TemplateEditor({ planId, initialPlan }: TemplateEditorProps) {
  const router = useRouter();
  const [name, setName] = useState(initialPlan?.name ?? "");
  const [lines, setLines] = useState<PlanLine[]>(() =>
    orderBySection(initialPlan?.lines ?? []),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const savedKey = useMemo(
    () =>
      JSON.stringify({
        name: initialPlan?.name ?? "",
        lines: orderBySection(initialPlan?.lines ?? []),
      }),
    [initialPlan],
  );
  const dirty = JSON.stringify({ name, lines }) !== savedKey;
  const planLines = lines.filter((line) => sectionOf(line) === "plan");
  const canSave = name.trim().length > 0 && planLines.length > 0;

  /** Saves and returns the template id (null when it couldn't save). */
  const save = async (): Promise<string | null> => {
    if (!canSave) {
      setError(
        name.trim()
          ? "Add at least one exercise to the plan."
          : "Give this template a name.",
      );
      return null;
    }
    setBusy(true);
    setError(null);
    try {
      const doc = templateDoc(name, lines, initialPlan);
      if (planId) {
        if (!(await updateWorkoutPlan(planId, doc))) throw new Error("save");
        return planId;
      }
      const id = await createWorkoutPlan(doc);
      if (!id) throw new Error("save");
      return id;
    } catch {
      setError("Couldn’t save. Check that you’re signed in and try again.");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const saveAndStay = async () => {
    const id = await save();
    if (id && !planId) router.replace(`/templates/${id}`);
    else if (id) router.refresh();
  };

  const startNow = async () => {
    const id = dirty || !planId ? await save() : planId;
    if (!id) return;
    const href = buildWorkoutHref(
      name,
      id,
      orderBySection(lines).map((line) => line.exerciseId),
    );
    if (href) router.push(href);
  };

  const deleteTemplate = async () => {
    if (
      !planId ||
      !window.confirm("Delete this template? This can’t be undone.")
    )
      return;
    setBusy(true);
    try {
      if (!(await deleteWorkoutPlan(planId))) throw new Error("delete");
      router.push("/planner");
    } catch {
      setError("Couldn’t delete this template.");
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-1 flex-col gap-4 pb-[calc(5rem+var(--bottom-nav-height,0px))]">
      <header className="flex items-center justify-between">
        <Link
          href="/planner"
          aria-label="Back to planner"
          className={`-ml-2.5 ${iconButton}`}
          onClick={(e) => {
            if (dirty && !window.confirm("Leave without saving your changes?"))
              e.preventDefault();
          }}
        >
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <h1 className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-50">
          {planId ? "Edit template" : "New template"}
        </h1>
        {planId ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <button
                  type="button"
                  aria-label="Template options"
                  className={`-mr-2.5 ${iconButton}`}
                />
              }
            >
              <MoreHorizontal className="size-4" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem
                variant="destructive"
                className="min-h-11 gap-2"
                onClick={() => void deleteTemplate()}
              >
                <Trash2 className="size-4" aria-hidden />
                Delete template
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : (
          <span className="size-11" aria-hidden />
        )}
      </header>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="template-name"
          className="text-xs font-medium tracking-wide text-zinc-500 uppercase dark:text-zinc-400"
        >
          Name
        </label>
        <input
          id="template-name"
          value={name}
          maxLength={NOTE_LIMITS.title}
          onChange={(e) => setName(e.target.value)}
          placeholder="Push day, Legs, Full body…"
          className="h-12 rounded-xl border border-zinc-200 bg-white px-3 text-[17px] font-semibold text-zinc-900 outline-none placeholder:font-normal placeholder:text-zinc-400 focus:ring-2 focus:ring-zinc-900/10 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
        />
      </div>

      <WorkoutLinesEditor
        lines={lines}
        onChange={(next) => {
          setLines(next);
          setError(null);
        }}
        removeFrom="this template"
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
        <div className="mx-auto flex w-full max-w-2xl gap-1.5 sm:px-2">
          <button
            type="button"
            disabled={busy || planLines.length === 0}
            onClick={() => void startNow()}
            className="h-11 rounded-lg border border-zinc-200 bg-white px-4 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
          >
            Start now
          </button>
          <button
            type="button"
            disabled={busy || !dirty}
            onClick={() => void saveAndStay()}
            className="h-11 min-w-0 flex-1 rounded-lg bg-emerald-700 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 dark:bg-emerald-600"
          >
            {busy ? "Saving…" : planId && !dirty ? "Saved" : "Save template"}
          </button>
        </div>
      </div>
    </div>
  );
}
