"use client";

import Link from "next/link";
import { Activity, ChevronRight, Dumbbell, Flame } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  shortDayLabel,
  weekNudge,
  type CalendarWorkoutItem,
  type HomeChartDay,
  type HomeChartWeek,
  type HomeConsistency,
  type HomeRecentItem,
  type HomeWeekDay,
  type HomeWeekGoal,
} from "@/features/home/home-model";

const dayCircle: Record<HomeWeekDay["state"], string> = {
  workout: "bg-emerald-700 text-white dark:bg-emerald-600",
  activity: "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-200",
  planned: "bg-orange-500 text-zinc-950 dark:bg-orange-400",
  in_progress:
    "bg-orange-500 text-zinc-950 ring-2 ring-inset ring-orange-800 dark:bg-orange-400",
  missed: "bg-red-700 text-white dark:bg-red-500 dark:text-zinc-950",
  empty: "",
};

const chartCell: Record<HomeChartDay, string> = {
  workout: "bg-emerald-700 dark:bg-emerald-500",
  activity: "bg-blue-400 dark:bg-blue-600",
  both: "bg-linear-135 from-emerald-700 from-50% to-blue-400 to-50% dark:from-emerald-500 dark:to-blue-600",
  rest: "bg-zinc-100 dark:bg-zinc-800",
  today:
    "border-[1.5px] border-zinc-900 bg-white dark:border-zinc-100 dark:bg-zinc-950",
  planned: "bg-orange-500 dark:bg-orange-400",
  in_progress:
    "bg-orange-500 ring-2 ring-inset ring-orange-800 dark:bg-orange-400",
  missed: "bg-red-700 dark:bg-red-500",
  ahead:
    "border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950",
};

const goalBar: Record<HomeChartWeek["goal"], string> = {
  hit: "bg-emerald-700 dark:bg-emerald-500",
  missed: "bg-zinc-200 dark:bg-zinc-800",
  open: "bg-emerald-200 dark:bg-emerald-900",
};

const linkClass =
  "text-[13px] font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100";

type HomeWeekProps = {
  todayKey: string;
  days: HomeWeekDay[];
  goal: HomeWeekGoal;
  consistency: HomeConsistency;
};

/** This week's goal and streak, the Sun–Sat days, and the last 16 weeks. */
export function HomeWeek({ todayKey, days, goal, consistency }: HomeWeekProps) {
  return (
    <section
      aria-labelledby="home-week-heading"
      data-tour="home-week"
      className="flex flex-col gap-2"
    >
      <div className="flex items-center justify-between">
        <h2
          id="home-week-heading"
          className="text-xs font-medium tracking-wide text-zinc-500 uppercase dark:text-zinc-400"
        >
          This week
        </h2>
        <Link href="/planner" className={linkClass}>
          Planner
        </Link>
      </div>
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white px-3 py-3.5 dark:border-zinc-800 dark:bg-zinc-950">
        <WeekGoal todayKey={todayKey} goal={goal} streak={consistency.streak} />
        <WeekDays days={days} />
        <ConsistencyChart consistency={consistency} />
      </div>
    </section>
  );
}

/** "1 of 3 workouts", the streak pill, goal segments and one encouraging line. Also used on Progress. */
export function WeekGoal({
  todayKey,
  goal,
  streak,
  linkStreak = true,
}: {
  todayKey: string;
  goal: HomeWeekGoal;
  streak: number;
  /** The pill links to Progress; turn off where it would link to the page you're on. */
  linkStreak?: boolean;
}) {
  const pillClass =
    "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-semibold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300";
  return (
    <div className="flex flex-col gap-2 px-0.5">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-baseline gap-1.5">
          <span className="font-mono text-[28px] font-medium tracking-tight text-zinc-900 dark:text-zinc-50">
            {goal.completed}
          </span>
          <span className="text-sm text-zinc-600 dark:text-zinc-400">
            of {goal.target} workouts
          </span>
        </p>
        {streak > 0 ? (
          linkStreak ? (
            <Link
              href="/progress"
              className={cn(
                pillClass,
                "hover:bg-emerald-100 dark:hover:bg-emerald-950",
              )}
            >
              <Flame className="size-3.5" aria-hidden />
              {streak}-week streak
            </Link>
          ) : (
            <span className={pillClass}>
              <Flame className="size-3.5" aria-hidden />
              {streak}-week streak
            </span>
          )
        ) : null}
      </div>
      <div
        aria-hidden
        className="grid gap-1"
        style={{
          gridTemplateColumns: `repeat(${goal.target}, minmax(0, 1fr))`,
        }}
      >
        {Array.from({ length: goal.target }, (_, i) => (
          <span
            key={i}
            className={cn(
              "h-1.5 rounded-full",
              i < goal.completed
                ? "bg-emerald-700 dark:bg-emerald-500"
                : "bg-zinc-200 dark:bg-zinc-800",
            )}
          />
        ))}
      </div>
      <p className="text-[13px] text-zinc-600 dark:text-zinc-400">
        {weekNudge(goal, streak, todayKey)}
      </p>
    </div>
  );
}

/** Tapping a planned day starts it; any other day opens the planner. */
export function WeekDays({ days }: { days: HomeWeekDay[] }) {
  return (
    <ol className="grid grid-cols-7 gap-1">
      {days.map((day) => (
        <li key={day.dateKey}>
          <Link
            href={day.href}
            aria-label={day.label}
            aria-current={day.isToday ? "date" : undefined}
            className="flex flex-col items-center gap-1.5 rounded-lg py-1 hover:bg-zinc-50 dark:hover:bg-zinc-900"
          >
            <span className="text-[11px] font-medium text-zinc-500" aria-hidden>
              {day.weekday}
            </span>
            <span
              aria-hidden
              className={cn(
                "inline-flex size-9 items-center justify-center rounded-full text-sm font-semibold",
                day.state === "empty" &&
                  (day.isPast
                    ? "bg-zinc-100 text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400"
                    : "border border-zinc-200 text-zinc-400 dark:border-zinc-800 dark:text-zinc-500"),
                dayCircle[day.state],
                day.isToday &&
                  day.state === "empty" &&
                  "border-[1.5px] border-zinc-900 text-zinc-900 dark:border-zinc-100 dark:text-zinc-100",
              )}
            >
              {day.dayOfMonth}
            </span>
          </Link>
        </li>
      ))}
    </ol>
  );
}

/** Past days and today open their details; days ahead aren't tappable. */
function isTappable(day: HomeChartDay): boolean {
  return (
    day === "workout" ||
    day === "activity" ||
    day === "both" ||
    day === "rest" ||
    day === "today" ||
    day === "planned" ||
    day === "in_progress" ||
    day === "missed"
  );
}

/** The last 16 weeks, one square per day; tap a past day or today to see what was logged. */
export function ConsistencyChart({
  consistency,
  showProgressLink = true,
}: {
  consistency: HomeConsistency;
  /** The "Progress" link under the legend; off on the Progress page itself. */
  showProgressLink?: boolean;
}) {
  const { weeks, longest, label, dayItems, calendarItems = {} } = consistency;
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selectedDay = selectedKey
    ? weeks
        .flatMap((w) =>
          w.days.map((day, i) => ({ day, dateKey: w.dateKeys[i] })),
        )
        .find((d) => d.dateKey === selectedKey)
    : undefined;
  return (
    <div className="flex flex-col gap-2.5 border-t border-zinc-100 px-0.5 pt-3 dark:border-zinc-800">
      <div className="flex items-baseline justify-between">
        <h3 className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
          Last {weeks.length} weeks
        </h3>
        {longest > 0 ? (
          <span className="text-xs text-zinc-500 dark:text-zinc-400">
            Longest streak{" "}
            <span className="font-mono text-zinc-900 dark:text-zinc-50">
              {longest} wk
            </span>
          </span>
        ) : null}
      </div>
      <p className="sr-only">{label}</p>
      <div
        className="grid gap-1"
        style={{
          gridTemplateColumns: `repeat(${weeks.length}, minmax(0, 1fr))`,
        }}
      >
        {weeks.map((week) => (
          <div key={week.startKey} className="flex flex-col gap-1">
            {week.days.map((day, i) => {
              const dateKey = week.dateKeys[i] ?? "";
              const pending = calendarItems[dateKey] ?? [];
              const hasMiss = pending.some((item) => item.status === "missed");
              const hasActive = pending.some(
                (item) => item.status === "in_progress",
              );
              const hasPlan = pending.some((item) => item.status === "planned");
              const secondary =
                day !== "missed" && hasMiss
                  ? "bg-red-700 dark:bg-red-500"
                  : day !== "planned" &&
                      day !== "in_progress" &&
                      (hasPlan || hasActive)
                    ? "bg-orange-500 dark:bg-orange-400"
                    : null;
              const className = cn(
                "relative aspect-square rounded-[3px]",
                chartCell[day],
              );
              if (!isTappable(day))
                return <span key={dateKey} className={className} />;
              const selected = dateKey === selectedKey;
              return (
                <button
                  key={dateKey}
                  type="button"
                  aria-pressed={selected}
                  aria-label={`${shortDayLabel(dateKey)}: ${[dayKindLabel(day), ...pending.map((item) => `${item.title}: ${statusLabel(item.status)}`)].join(", ")}`}
                  onClick={() => setSelectedKey(selected ? null : dateKey)}
                  className={cn(
                    className,
                    "hover:ring-2 hover:ring-zinc-400/60 focus-visible:ring-2 focus-visible:ring-zinc-500 focus-visible:outline-none",
                    selected &&
                      "ring-2 ring-zinc-700 hover:ring-zinc-700 dark:ring-zinc-200",
                  )}
                >
                  {secondary ? (
                    <span
                      aria-hidden
                      className={cn(
                        "absolute right-0 top-0 size-1.5 rounded-full ring-1 ring-white dark:ring-zinc-950",
                        secondary,
                      )}
                    />
                  ) : null}
                  {day === "in_progress" ? (
                    <span
                      aria-hidden
                      className="absolute inset-1 rounded-full bg-zinc-950"
                    />
                  ) : null}
                </button>
              );
            })}
            <span className={cn("h-1 rounded-full", goalBar[week.goal])} />
          </div>
        ))}
      </div>
      {selectedKey && selectedDay ? (
        <DayDetails
          dateKey={selectedKey}
          isToday={selectedDay.day === "today"}
          items={dayItems[selectedKey] ?? []}
          pending={calendarItems[selectedKey] ?? []}
        />
      ) : null}
      <div className="flex items-center justify-between gap-2">
        <div
          className="flex flex-wrap gap-2.5 text-[11px] text-zinc-500 dark:text-zinc-400"
          aria-hidden
        >
          <span className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded-[2px] bg-emerald-700 dark:bg-emerald-500" />
            Workout
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="size-2.5 rounded-[2px] bg-blue-400 dark:bg-blue-600" />
            Activity
          </span>
          <span className="inline-flex items-center gap-1">
            <span className={cn("size-2.5 rounded-[2px]", chartCell.both)} />
            Both
          </span>
          {(["rest", "planned", "in_progress", "missed"] as const).map(
            (kind) => (
              <span key={kind} className="inline-flex items-center gap-1">
                <span
                  className={cn("size-2.5 rounded-[2px]", chartCell[kind])}
                />
                {dayKindLabel(kind)}
              </span>
            ),
          )}
          <span className="inline-flex items-center gap-1">
            <span className="h-1 w-3 rounded-full bg-emerald-700 dark:bg-emerald-500" />
            Goal hit
          </span>
        </div>
        {showProgressLink ? (
          <Link
            href="/progress"
            className={cn(linkClass, "inline-flex min-h-8 items-center")}
          >
            Progress
          </Link>
        ) : null}
      </div>
    </div>
  );
}

function dayKindLabel(day: HomeChartDay): string {
  if (day === "workout") return "workout";
  if (day === "activity") return "activity";
  if (day === "both") return "workout and activity";
  if (day === "today") return "today";
  if (day === "planned") return "Planned";
  if (day === "in_progress") return "In progress";
  if (day === "missed") return "Missed";
  if (day === "ahead") return "nothing planned";
  return "rest day";
}

function statusLabel(status: CalendarWorkoutItem["status"]) {
  return status === "in_progress"
    ? "In progress"
    : status === "missed"
      ? "Missed"
      : "Planned";
}

/** What was logged or scheduled on the tapped day. */
function DayDetails({
  dateKey,
  isToday,
  items,
  pending,
}: {
  dateKey: string;
  isToday: boolean;
  items: HomeRecentItem[];
  pending: CalendarWorkoutItem[];
}) {
  return (
    <div
      aria-live="polite"
      className="flex flex-col gap-1.5 rounded-lg border border-zinc-100 bg-zinc-50/80 p-3 dark:border-zinc-800 dark:bg-zinc-900/50"
    >
      <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">
        {isToday ? `Today · ${shortDayLabel(dateKey)}` : shortDayLabel(dateKey)}
      </p>
      {pending.map((item) => (
        <Link
          key={item.id}
          href={
            item.status === "in_progress"
              ? `/workout?s=${encodeURIComponent(item.id)}`
              : "/planner"
          }
          className="flex min-h-11 items-center gap-2 rounded-md text-sm font-medium"
        >
          <span
            className={cn(
              "size-2.5 shrink-0 rounded-full",
              chartCell[item.status],
            )}
          />
          <span className="flex-1">
            {item.title} · {statusLabel(item.status)}
          </span>
          <span className="text-xs text-zinc-500">
            {item.status === "in_progress" ? "Resume" : "Planner"}
          </span>
        </Link>
      ))}
      {items.length === 0 && pending.length === 0 ? (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {isToday
            ? "Nothing logged yet. Log a workout or activity when you're ready."
            : "Rest day. Recovery is part of training, and rest days don't break your weekly goal."}
        </p>
      ) : (
        <ul className="flex flex-col">
          {items.map((item) => (
            <li key={`${item.kind}-${item.id}`}>
              <Link
                href={item.href}
                className="-mx-1 flex min-h-11 items-center gap-2.5 rounded-md px-1 hover:bg-white dark:hover:bg-zinc-900"
              >
                <span
                  aria-hidden
                  className={cn(
                    "inline-flex size-7 shrink-0 items-center justify-center rounded-full",
                    item.kind === "workout"
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                      : "bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-300",
                  )}
                >
                  {item.kind === "workout" ? (
                    <Dumbbell className="size-3.5" />
                  ) : (
                    <Activity className="size-3.5" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-zinc-900 dark:text-zinc-50">
                    {item.title}
                  </span>
                  <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">
                    {item.meta}
                  </span>
                </span>
                <ChevronRight
                  className="size-4 shrink-0 text-zinc-400"
                  aria-hidden
                />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
