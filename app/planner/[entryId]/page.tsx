"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { PlannedWorkoutEditor } from "@/features/planner/planned-workout-editor";
import { agendaHeading } from "@/features/planner/planner-model";
import { editEntryHref } from "@/lib/planner-list-items";
import { getPlannedWorkout } from "@/lib/planner-repository";
import { plannedWorkoutLines } from "@/lib/planned-workout-lines";
import { localDateKeyFromMs } from "@/lib/workout-date";
import { getWorkoutPlan } from "@/lib/workout-plan-repository";
import type { PlanLine } from "@/lib/workout-types";

type Loaded = {
  when: string;
  label: string;
  lines: PlanLine[];
  templateName: string | null;
};

async function loadPlannedWorkout(entryId: string): Promise<Loaded | null> {
  const entry = await getPlannedWorkout(entryId);
  if (!entry || !editEntryHref(entry)) return null;
  const template =
    entry.planId && !entry.planId.startsWith("starter-")
      ? await getWorkoutPlan(entry.planId)
      : null;
  return {
    when:
      entry.dateKey === null
        ? "Unscheduled"
        : agendaHeading(entry.dateKey, localDateKeyFromMs(Date.now())),
    label: entry.label,
    lines: plannedWorkoutLines(entry, template?.plan.lines ?? []),
    templateName: template?.plan.name ?? null,
  };
}

export default function EditPlannedWorkoutPage() {
  const { entryId } = useParams<{ entryId: string }>();
  return <PlannedWorkoutLoader key={entryId} entryId={entryId} />;
}

function PlannedWorkoutLoader({ entryId }: { entryId: string }) {
  const [loaded, setLoaded] = useState<Loaded | null | "loading">("loading");
  const { user, loading } = useAuth();

  // Wait for sign-in to settle; reading before it does looks like "not found" on reload.
  useEffect(() => {
    if (loading) return;
    let cancelled = false;
    void loadPlannedWorkout(entryId)
      .catch(() => null)
      .then((result) => {
        if (!cancelled) setLoaded(result);
      });
    return () => {
      cancelled = true;
    };
  }, [entryId, loading, user]);

  if (loaded === "loading") {
    return (
      <div className="py-8 text-center text-sm text-zinc-500">Loading…</div>
    );
  }

  if (loaded === null) {
    return (
      <div className="space-y-4 py-4">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Couldn’t open this workout. It may already be done or removed, or you
          may be signed out or offline.
        </p>
        <Link
          href="/planner"
          className="inline-flex text-sm font-medium text-zinc-900 underline dark:text-zinc-100"
        >
          ← Planner
        </Link>
      </div>
    );
  }

  return (
    <PlannedWorkoutEditor
      entryId={entryId}
      when={loaded.when}
      initialLabel={loaded.label}
      initialLines={loaded.lines}
      templateName={loaded.templateName}
    />
  );
}
