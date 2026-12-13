import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  dayFill,
  type DayFill,
  type PlannerCalendarDay,
  type PlannerView,
} from "@/features/planner/planner-model";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];

type PlannerCalendarProps = {
  view: PlannerView;
  title: string;
  days: PlannerCalendarDay[];
  selectedKey: string;
  onSelect: (dateKey: string) => void;
  onPrev: () => void;
  onNext: () => void;
};

/** Cell fill for what was logged: green = workout, blue = activity, split diagonally = both. */
const FILL_CLASS: Record<Exclude<DayFill, null>, string> = {
  workout: "bg-emerald-300 dark:bg-emerald-700",
  activity: "bg-blue-400 dark:bg-blue-700",
  both: "bg-linear-135 from-emerald-300 from-50% to-blue-400 to-50% dark:from-emerald-700 dark:to-blue-700",
};

/** A ring dot under the date for a planned workout or reminder. */
function PlannedDot({ day }: { day: PlannerCalendarDay }) {
  const m = day.markers;
  if (!m || !(m.hasPlan || m.hasReminder)) {
    return <span className="size-1.5" aria-hidden />;
  }
  return (
    <span
      className="size-1.5 rounded-full border-[1.5px] border-emerald-700 dark:border-emerald-300"
      aria-hidden
    />
  );
}

function LegendSwatch({ className }: { className: string }) {
  return <span className={cn("size-3 rounded-[3px]", className)} aria-hidden />;
}

export function PlannerCalendar({
  view,
  title,
  days,
  selectedKey,
  onSelect,
  onPrev,
  onNext,
}: PlannerCalendarProps) {
  const unit = view === "week" ? "week" : "month";
  return (
    <section
      aria-label="Calendar"
      className="flex flex-col gap-2 rounded-2xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950"
    >
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={onPrev}
          aria-label={`Previous ${unit}`}
          className="inline-flex size-10 items-center justify-center rounded-lg text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
        >
          <ChevronLeft className="size-[18px]" aria-hidden />
        </button>
        <h2
          className="text-[15px] font-semibold text-zinc-900 dark:text-zinc-50"
          aria-live="polite"
        >
          {title}
        </h2>
        <button
          type="button"
          onClick={onNext}
          aria-label={`Next ${unit}`}
          className="inline-flex size-10 items-center justify-center rounded-lg text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-900"
        >
          <ChevronRight className="size-[18px]" aria-hidden />
        </button>
      </div>
      <div
        className="grid grid-cols-7 gap-0.5 text-center text-[11px] font-medium text-zinc-500"
        aria-hidden
      >
        {WEEKDAYS.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const selected = day.dateKey === selectedKey;
          const fill = day.inRange ? dayFill(day.markers) : null;
          return (
            <button
              key={day.dateKey}
              type="button"
              aria-label={day.label}
              aria-pressed={selected}
              onClick={() => onSelect(day.dateKey)}
              className={cn(
                "flex h-12 flex-col items-center justify-center gap-1 rounded-[10px] text-sm",
                fill
                  ? FILL_CLASS[fill]
                  : "hover:bg-zinc-100 dark:hover:bg-zinc-900",
                selected &&
                  "font-semibold outline-2 outline-offset-1 outline-zinc-900 dark:outline-zinc-100",
                day.isToday &&
                  "border-[1.5px] border-zinc-900 font-semibold dark:border-zinc-100",
                day.inRange
                  ? "text-zinc-900 dark:text-zinc-50"
                  : "text-zinc-300 dark:text-zinc-700",
              )}
            >
              {day.dayOfMonth}
              <PlannedDot day={day} />
            </button>
          );
        })}
      </div>
      <ul className="flex flex-wrap gap-3 pt-1 text-[11px] text-zinc-500">
        <li className="inline-flex items-center gap-1.5">
          <LegendSwatch className={FILL_CLASS.workout} />
          Workout
        </li>
        <li className="inline-flex items-center gap-1.5">
          <LegendSwatch className={FILL_CLASS.activity} />
          Activity
        </li>
        <li className="inline-flex items-center gap-1.5">
          <LegendSwatch className={FILL_CLASS.both} />
          Both
        </li>
        <li className="inline-flex items-center gap-1.5">
          <span
            className="size-1.5 rounded-full border-[1.5px] border-emerald-700 dark:border-emerald-300"
            aria-hidden
          />
          Planned
        </li>
      </ul>
    </section>
  );
}
