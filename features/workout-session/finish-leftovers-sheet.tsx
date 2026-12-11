"use client";

import { BottomSheet } from "@/components/ui/bottom-sheet";
import { cn } from "@/lib/utils";
import type { SessionExercise } from "@/features/workout-session/session-model";
import {
  alreadyPlanned,
  plannedDayLabel,
  setsLeft,
  type LeftoverChoice,
  type LeftoverDestination,
  type PlannedDay,
} from "@/features/workout-session/leftovers";

type FinishLeftoversSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workoutTitle: string;
  /** "3 exercises · 11 sets" for what you did. */
  doneSummary: string;
  items: SessionExercise[];
  /** Planned workouts leftovers can join; "loading" while we look. */
  upcoming: PlannedDay[] | "loading";
  destination: LeftoverDestination;
  /** The first day a new workout can go on. */
  tomorrowKey: string;
  onDestinationChange: (destination: LeftoverDestination) => void;
  choices: Record<string, LeftoverChoice>;
  onChoose: (lineId: string, choice: LeftoverChoice) => void;
  finishing: boolean;
  onFinish: () => void;
};

/** Select value for "a new workout on a day I pick". */
const NEW_WORKOUT = "new";

const CHOICES: Array<{ choice: LeftoverChoice; label: string }> = [
  { choice: "next", label: "Next time" },
  { choice: "later", label: "Later" },
  { choice: "drop", label: "Drop" },
];

const field =
  "h-11 min-w-0 rounded-lg border border-zinc-200 bg-white px-3 text-base text-zinc-900 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

/** "2 sets left · already in Push day" */
function itemMeta(
  item: SessionExercise,
  choice: LeftoverChoice | undefined,
  destination: LeftoverDestination,
): string {
  const left = setsLeft(item);
  const sets = `${left} ${left === 1 ? "set" : "sets"} left`;
  return choice === "next" &&
    destination.kind === "planned" &&
    alreadyPlanned(item.exercise.id, destination)
    ? `${sets} · already in ${destination.day.label}`
    : sets;
}

/**
 * E3: you're done, and here's what you didn't get to. Next time, Later, or
 * Drop for each, and which day "Next time" means.
 */
export function FinishLeftoversSheet({
  open,
  onOpenChange,
  workoutTitle,
  doneSummary,
  items,
  upcoming,
  destination,
  tomorrowKey,
  onDestinationChange,
  choices,
  onChoose,
  finishing,
  onFinish,
}: FinishLeftoversSheetProps) {
  const loading = upcoming === "loading";
  const plannedDays = loading ? [] : upcoming;

  const pickDestination = (value: string) => {
    const day = plannedDays.find((candidate) => candidate.entryId === value);
    onDestinationChange(
      day ? { kind: "planned", day } : { kind: "day", dateKey: tomorrowKey },
    );
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={`Nice work. ${workoutTitle}’s in.`}
      description={doneSummary}
      footer={
        <div className="flex flex-col gap-2">
          <button
            type="button"
            disabled={finishing || loading}
            onClick={onFinish}
            className="h-12 w-full rounded-lg bg-emerald-700 text-[15px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500"
          >
            {finishing ? "Saving…" : "Finish workout"}
          </button>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="h-12 w-full rounded-lg border border-zinc-200 text-[15px] font-semibold hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Keep going
          </button>
        </div>
      }
    >
      <div className="flex flex-col px-4 pb-2">
        <h3 className="border-t border-zinc-100 pt-3 text-xs font-medium tracking-wide text-zinc-600 uppercase dark:border-zinc-800 dark:text-zinc-400">
          You didn&rsquo;t get to these
        </h3>
        <div className="mt-2 flex flex-col gap-1.5">
          <label htmlFor="leftovers-destination" className="text-sm">
            Next time is
          </label>
          <div className="flex gap-2">
            <select
              id="leftovers-destination"
              value={
                destination.kind === "planned"
                  ? destination.day.entryId
                  : NEW_WORKOUT
              }
              disabled={loading}
              onChange={(e) => pickDestination(e.target.value)}
              className={cn(field, "flex-1")}
            >
              <option value={NEW_WORKOUT}>A new workout</option>
              {plannedDays.map((day) => (
                <option key={day.entryId} value={day.entryId}>
                  {plannedDayLabel(day.dateKey)} · {day.label}
                </option>
              ))}
            </select>
            {destination.kind === "day" ? (
              <input
                type="date"
                aria-label="Day for the new workout"
                value={destination.dateKey}
                min={tomorrowKey}
                disabled={loading}
                onChange={(e) => {
                  // Clearing the field, or typing a past day, keeps the last good one.
                  if (e.target.value >= tomorrowKey)
                    onDestinationChange({
                      kind: "day",
                      dateKey: e.target.value,
                    });
                }}
                className={cn(field, "flex-1")}
              />
            ) : null}
          </div>
        </div>
        <ul className="flex flex-col">
          {items.map((item) => (
            <li
              key={item.lineId}
              className="flex flex-col gap-2 border-b border-zinc-100 py-2.5 dark:border-zinc-800"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-medium">
                    {item.exercise.name}
                  </span>
                  <span className="block truncate text-xs text-zinc-600 dark:text-zinc-400">
                    {itemMeta(item, choices[item.lineId], destination)}
                  </span>
                </span>
                <span
                  className={cn(
                    "shrink-0 rounded-full border border-zinc-200 px-2 py-0.5 text-[11px] font-semibold tracking-wide uppercase dark:border-zinc-700",
                    item.section === "maybe"
                      ? "text-zinc-500 dark:text-zinc-400"
                      : "text-zinc-900 dark:text-zinc-100",
                  )}
                >
                  {item.section === "maybe" ? "Maybe" : "Plan"}
                </span>
              </div>
              <div
                role="group"
                aria-label={`What to do with ${item.exercise.name}`}
                className="grid grid-cols-3 gap-[3px] rounded-[10px] border border-zinc-200 bg-zinc-100 p-[3px] dark:border-zinc-700 dark:bg-zinc-900"
              >
                {CHOICES.map(({ choice, label }) => {
                  const pressed = choices[item.lineId] === choice;
                  return (
                    <button
                      key={choice}
                      type="button"
                      aria-pressed={pressed}
                      disabled={loading}
                      onClick={() => onChoose(item.lineId, choice)}
                      className={cn(
                        "h-10 rounded-lg text-[13px] disabled:opacity-60",
                        pressed
                          ? "bg-white font-semibold text-zinc-900 shadow-sm dark:bg-zinc-700 dark:text-zinc-50"
                          : "font-medium text-zinc-600 dark:text-zinc-400",
                      )}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-2.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
          {loading
            ? "Checking your planner…"
            : "Later puts it in Unscheduled. Sets you did stay in this workout. Maybes default to Drop, and dropping is never counted as missed."}
        </p>
      </div>
    </BottomSheet>
  );
}
