"use client";

import { Check, Trash2 } from "lucide-react";
import { useState } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { cn } from "@/lib/utils";

export type RemovableExercise = {
  lineId: string;
  name: string;
  /** "Not started", "3 sets", "Maybe · Not started". */
  detail: string;
  /** Nothing logged yet, so "Select not started" picks it. */
  notStarted: boolean;
};

type RemoveExercisesSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  exercises: RemovableExercise[];
  /** Saving (finished workouts save right away); keeps the sheet open and disables it. */
  removing?: boolean;
  onRemove: (lineIds: string[]) => void;
};

function exercisesLabel(count: number): string {
  return `${count} exercise${count === 1 ? "" : "s"}`;
}

/**
 * Pick several exercises and remove them in one go, e.g. the leftovers of a
 * plan you only did half of. "Select not started" picks those in one tap.
 * Mount with a fresh `key` per open so the selection starts empty.
 */
export function RemoveExercisesSheet({
  open,
  onOpenChange,
  exercises,
  removing = false,
  onRemove,
}: RemoveExercisesSheetProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const notStartedIds = exercises
    .filter((item) => item.notStarted)
    .map((item) => item.lineId);
  const picked = exercises.filter((item) => selected.has(item.lineId));
  const pickedWithSets = picked.filter((item) => !item.notStarted).length;

  const toggle = (lineId: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(lineId)) next.delete(lineId);
      else next.add(lineId);
      return next;
    });

  const remove = () => {
    if (picked.length === 0 || removing) return;
    // Logged sets go with the exercise, so say so before removing any.
    if (
      pickedWithSets > 0 &&
      !window.confirm(
        `Remove ${exercisesLabel(picked.length)}? ${pickedWithSets === 1 ? "1 of them has" : `${pickedWithSets} of them have`} logged sets, which will be removed too.`,
      )
    ) {
      return;
    }
    onRemove(picked.map((item) => item.lineId));
  };

  const allNotStartedPicked =
    notStartedIds.length > 0 && notStartedIds.every((id) => selected.has(id));

  return (
    <BottomSheet
      open={open}
      onOpenChange={(next) => !removing && onOpenChange(next)}
      variant="fullscreen"
      title="Remove exercises"
      description="Pick the exercises you didn’t do. Their sets and notes go with them."
      footer={
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={picked.length === 0 || removing}
            onClick={remove}
            className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-red-600 text-[15px] font-semibold text-white hover:bg-red-700 disabled:opacity-50 dark:bg-red-600 dark:hover:bg-red-500"
          >
            <Trash2 className="size-4" aria-hidden />
            {removing
              ? "Removing…"
              : picked.length === 0
                ? "Remove exercises"
                : `Remove ${exercisesLabel(picked.length)}`}
          </button>
          <button
            type="button"
            disabled={removing}
            onClick={() => onOpenChange(false)}
            className="h-12 w-full rounded-lg border border-zinc-200 bg-white text-[15px] font-semibold text-zinc-900 hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
          >
            Cancel
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-2 px-4 py-2">
        <div className="flex min-h-9 items-center justify-between gap-2">
          <p
            className="text-xs text-zinc-500 dark:text-zinc-400"
            aria-live="polite"
          >
            {picked.length === 0
              ? "None selected"
              : `${picked.length} selected`}
          </p>
          <div className="flex items-center gap-1">
            {notStartedIds.length > 0 ? (
              <button
                type="button"
                disabled={removing}
                onClick={() =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    for (const id of notStartedIds) {
                      if (allNotStartedPicked) next.delete(id);
                      else next.add(id);
                    }
                    return next;
                  })
                }
                className="inline-flex h-9 items-center rounded-lg px-2 text-[13px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-900"
              >
                {allNotStartedPicked
                  ? "Unselect not started"
                  : `Select not started (${notStartedIds.length})`}
              </button>
            ) : null}
            {selected.size > 0 ? (
              <button
                type="button"
                disabled={removing}
                onClick={() => setSelected(new Set())}
                className="inline-flex h-9 items-center rounded-lg px-2 text-[13px] font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-300 dark:hover:bg-zinc-900"
              >
                Clear
              </button>
            ) : null}
          </div>
        </div>

        <ul className="flex flex-col gap-2">
          {exercises.map((item) => {
            const isSelected = selected.has(item.lineId);
            return (
              <li key={item.lineId}>
                <button
                  type="button"
                  disabled={removing}
                  onClick={() => toggle(item.lineId)}
                  aria-pressed={isSelected}
                  className={cn(
                    "flex min-h-14 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left transition active:scale-[0.99] disabled:opacity-60",
                    isSelected
                      ? "border-red-500 bg-red-50/80 dark:border-red-500 dark:bg-red-950/30"
                      : "border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950",
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      "flex size-6 shrink-0 items-center justify-center rounded-md border",
                      isSelected
                        ? "border-red-600 bg-red-600 text-white dark:border-red-500 dark:bg-red-500"
                        : "border-zinc-300 bg-white text-transparent dark:border-zinc-600 dark:bg-zinc-950",
                    )}
                  >
                    <Check className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium text-zinc-900 dark:text-zinc-50">
                      {item.name}
                    </span>
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                      {item.detail}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </BottomSheet>
  );
}
