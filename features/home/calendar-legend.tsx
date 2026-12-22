"use client";

import { Info } from "lucide-react";
import { useState } from "react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import type { HomeChartDay } from "@/features/home/home-model";
import { cn } from "@/lib/utils";

/** Square colors, shared by the chart, its legend and the guide so they can't drift apart. */
export const chartCell: Record<HomeChartDay, string> = {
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

export const goalHitBar = "bg-emerald-700 dark:bg-emerald-500";

type GuideEntry = {
  symbol: HomeChartDay | "goal";
  name: string;
  meaning: string;
};

const LOGGED: GuideEntry[] = [
  { symbol: "workout", name: "Workout", meaning: "Finished a workout" },
  { symbol: "activity", name: "Activity", meaning: "Logged an activity" },
  { symbol: "both", name: "Both", meaning: "Did both on the same day" },
  { symbol: "goal", name: "Goal hit", meaning: "Met your weekly goal" },
];

const WORKOUT_PLANS: GuideEntry[] = [
  { symbol: "planned", name: "Planned", meaning: "Scheduled for later" },
  {
    symbol: "in_progress",
    name: "In progress",
    meaning: "Started but not finished",
  },
  {
    symbol: "missed",
    name: "Missed",
    meaning: "Planned day passed without a workout",
  },
];

/** What was logged, in one line; the info button explains every symbol. */
export function CalendarLegend() {
  const [guideOpen, setGuideOpen] = useState(false);
  return (
    <div className="flex items-center justify-between gap-2">
      <ul
        className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-zinc-500 dark:text-zinc-400"
        aria-hidden
      >
        {LOGGED.map(({ symbol, name }) => (
          <li key={symbol} className="inline-flex items-center gap-1">
            <span
              className={
                symbol === "goal"
                  ? cn("h-1 w-3 rounded-full", goalHitBar)
                  : cn("size-2.5 rounded-[2px]", chartCell[symbol])
              }
            />
            {name}
          </li>
        ))}
      </ul>
      <button
        type="button"
        aria-label="Calendar guide"
        aria-haspopup="dialog"
        onClick={() => setGuideOpen(true)}
        className="-my-2 -mr-3 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100"
      >
        <Info className="size-[18px]" aria-hidden />
      </button>
      <CalendarGuideSheet open={guideOpen} onOpenChange={setGuideOpen} />
    </div>
  );
}

function CalendarGuideSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Calendar guide"
      showClose
    >
      <div className="flex flex-col gap-4 px-4 pt-1 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
        <GuideSection heading="Logged" entries={LOGGED} />
        <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
          <GuideSection heading="Workout plans" entries={WORKOUT_PLANS} />
        </div>
      </div>
    </BottomSheet>
  );
}

function GuideSection({
  heading,
  entries,
}: {
  heading: string;
  entries: GuideEntry[];
}) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-xs font-medium tracking-wide text-zinc-500 uppercase dark:text-zinc-400">
        {heading}
      </h3>
      <dl>
        {entries.map(({ symbol, name, meaning }) => (
          <div key={symbol} className="flex min-h-9 items-center gap-3 py-1.5">
            <dt className="flex w-28 shrink-0 items-center gap-2.5 text-sm font-medium">
              <span
                aria-hidden
                className="inline-flex w-3.5 shrink-0 justify-center"
              >
                <span
                  className={
                    symbol === "goal"
                      ? cn("h-1 w-3 rounded-full", goalHitBar)
                      : cn("size-3.5 rounded-[3px]", chartCell[symbol])
                  }
                />
              </span>
              {name}
            </dt>
            <dd className="text-[13px] text-zinc-600 dark:text-zinc-400">
              {meaning}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
