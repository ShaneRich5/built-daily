import type { ScheduledWorkoutDoc } from "./planner-types";
import { NOTE_LIMITS } from "./workout-types";

export type NewScheduledWorkoutInput = Pick<
  ScheduledWorkoutDoc,
  "label" | "planId" | "exerciseIds"
> & {
  /** A local day, or null for Unscheduled. */
  dateKey: string | null;
  /** Links the entry to a plan together ("I'm in"). Both or neither. */
  sharedPlanId?: string | null;
  groupId?: string | null;
};

export function newScheduledWorkoutFields(input: NewScheduledWorkoutInput) {
  const label = input.label.trim().slice(0, NOTE_LIMITS.title);
  if (!label) return null;

  const dateKey = input.dateKey == null ? null : input.dateKey.trim();
  if (dateKey !== null && !/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;

  const exerciseIds = input.exerciseIds.slice(0, 40);
  const planId =
    input.planId == null || input.planId === ""
      ? null
      : input.planId.slice(0, 128);

  const shared =
    input.sharedPlanId && input.groupId
      ? {
          sharedPlanId: input.sharedPlanId.slice(0, 128),
          groupId: input.groupId.slice(0, 128),
        }
      : {};

  return {
    dateKey,
    label,
    planId,
    exerciseIds,
    status: "planned",
    sessionId: null,
    ...shared,
  } as const;
}
