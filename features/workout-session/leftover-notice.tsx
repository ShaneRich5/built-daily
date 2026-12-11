import { Button } from "@/components/ui/button";
import {
  leftoverSummary,
  type LeftoverPlan,
} from "@/features/workout-session/leftovers";

/** After Finish: where the leftovers went, or a way to try again. */
export function LeftoverNotice({
  plan,
  failed,
  onRetry,
}: {
  plan: LeftoverPlan;
  failed: boolean;
  onRetry: () => void;
}) {
  const summary = leftoverSummary(plan);
  if (!summary) return null;
  return (
    <div
      role={failed ? "alert" : "status"}
      className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-zinc-200 px-4 py-3 text-sm text-zinc-700 dark:border-zinc-800 dark:text-zinc-300"
    >
      <p>
        {failed
          ? "Your leftovers didn’t reach the planner. The workout isn’t affected."
          : summary}
      </p>
      {failed ? (
        <Button type="button" variant="outline" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </div>
  );
}
