"use client";

import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { firestoreLeftoverPlanner } from "@/features/workout-session/leftover-planner";
import { LeftoverNotice } from "@/features/workout-session/leftover-notice";
import type {
  LeftoverPlan,
  LeftoverPlanner,
} from "@/features/workout-session/leftovers";
import { WorkoutSessionScreen } from "@/features/workout-session/workout-session-screen";
import { useAuth } from "@/components/auth-provider";
import { FinishConfetti } from "@/components/finish-confetti";
import { WorkoutSavedExport } from "@/components/workout-saved-export";
import {
  resolveExercisesFromUrl,
  type CatalogExercise,
} from "@/lib/exercise-catalog";
import {
  buildWorkoutSessionDoc,
  createLineId,
  emptyUiSetRow,
  setLogToUiSetRow,
  type ActiveWorkoutFinishSnapshot,
  type UiSetRow,
} from "@/lib/workout-session-mapper";
import {
  alternateFromExercise,
  exerciseFromAlternate,
  type LineSection,
} from "@/lib/line-grouping";
import { getCarriedLines } from "@/lib/planner-repository";
import { getWorkoutPlan } from "@/lib/workout-plan-repository";
import {
  createInProgressWorkoutSession,
  deleteWorkoutSession,
  getWorkoutSession,
  saveCompletedWorkoutSession,
  upsertWorkoutSession,
} from "@/lib/workout-session-repository";
import type {
  PlanLine,
  WorkoutPlanDoc,
  WorkoutSessionDoc,
} from "@/lib/workout-types";
import { isDefaultWorkoutTitle, localDateKeyFromMs } from "@/lib/workout-date";

const QUERY_EXERCISES = "e";
const QUERY_TITLE = "t";
const QUERY_PLAN = "p";
const QUERY_SESSION = "s";
/** Planner entry whose carried-over sets, notes and sections to load. */
const QUERY_CARRIED = "c";

type ResumeBundle = {
  sessionId: string;
  title: string;
  titleIsCustom: boolean;
  workoutDate: string | null;
  workoutTime: string | null;
  planId: string | null;
  exercises: CatalogExercise[];
  lineIds: string[];
  setsByExercise: UiSetRow[][];
  sections: LineSection[];
  alternates: CatalogExercise[][];
  workoutNote: string;
  exerciseNotesById: Record<string, string>;
  activeDurationMs: number;
  sessionStartedAtMs: number;
};

function sessionToResumeBundle(
  sessionId: string,
  session: WorkoutSessionDoc,
): ResumeBundle {
  const exercises: CatalogExercise[] = session.lines.map((line) => ({
    id: line.exerciseId,
    name: line.nameSnapshot,
    metric: line.metric,
  }));
  const lineIds = session.lines.map((l) => l.lineId);
  const setsByExercise = session.lines.map((line) =>
    line.sets.length > 0 ? line.sets.map(setLogToUiSetRow) : [emptyUiSetRow()],
  );
  const sections = session.lines.map(
    (line): LineSection => line.section ?? "plan",
  );
  const alternates = session.lines.map((line) =>
    (line.alternates ?? []).map(exerciseFromAlternate),
  );
  const exerciseNotesById: Record<string, string> = {};
  for (const line of session.lines) {
    const n = session.exerciseNotesByLineId?.[line.lineId];
    if (n) exerciseNotesById[line.exerciseId] = n;
  }
  return {
    sessionId,
    title: session.title,
    titleIsCustom: !isDefaultWorkoutTitle(
      session.title,
      session.workoutDate,
      session.startedAt.getTime(),
    ),
    workoutDate: session.workoutDate,
    workoutTime: session.workoutTime,
    planId: session.planId,
    exercises,
    lineIds,
    setsByExercise,
    sections,
    alternates,
    workoutNote: session.workoutNote ?? "",
    exerciseNotesById,
    activeDurationMs:
      session.activeDurationSec != null && session.activeDurationSec > 0
        ? session.activeDurationSec * 1000
        : 0,
    sessionStartedAtMs: session.startedAt.getTime(),
  };
}

export function ActiveWorkoutFromUrl() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading, firebaseReady } = useAuth();

  const sessionIdParam = searchParams.get(QUERY_SESSION)?.trim() || null;

  const { title, titleIsCustom, ids, planId } = useMemo(() => {
    const raw = searchParams.get(QUERY_EXERCISES);
    const titleParam = searchParams.get(QUERY_TITLE);
    const planParam = searchParams.get(QUERY_PLAN);
    const parsedIds = raw
      ? raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const hasCustomTitle = Boolean(titleParam && titleParam.trim().length > 0);
    const titleResolved = hasCustomTitle ? titleParam!.trim() : "";
    const planResolved =
      planParam && planParam.trim().length > 0 ? planParam.trim() : null;
    return {
      title: titleResolved,
      titleIsCustom: hasCustomTitle,
      ids: parsedIds,
      planId: planResolved,
    };
  }, [searchParams]);

  // Always load a saved template. Catalog-only templates still contain useful
  // defaults such as target sets and exercise notes.
  const needsPlanFetch = Boolean(
    !sessionIdParam && planId && !planId.startsWith("starter-"),
  );

  const carriedEntryId = sessionIdParam
    ? null
    : searchParams.get(QUERY_CARRIED)?.trim() || null;
  const [carriedLoad, setCarriedLoad] = useState<{
    entryId: string;
    lines: PlanLine[];
  } | null>(null);
  useEffect(() => {
    if (!carriedEntryId || !user) return;
    let cancelled = false;
    void getCarriedLines(carriedEntryId)
      .catch(() => [])
      .then((lines) => {
        if (!cancelled) setCarriedLoad({ entryId: carriedEntryId, lines });
      });
    return () => {
      cancelled = true;
    };
  }, [carriedEntryId, user]);
  const carriedLoaded =
    carriedEntryId !== null && carriedLoad?.entryId === carriedEntryId;
  const carriedReady =
    !carriedEntryId || carriedLoaded || (!authLoading && !user);

  const fetchKey = needsPlanFetch && planId ? `${planId}:${ids.join(",")}` : "";

  const [planLoad, setPlanLoad] = useState<{
    key: string;
    doc: WorkoutPlanDoc | null;
  } | null>(null);
  const [resumeLoad, setResumeLoad] = useState<{
    sessionId: string;
    resume: ResumeBundle | null;
  } | null>(null);
  const resume: ResumeBundle | null | "loading" = sessionIdParam
    ? resumeLoad?.sessionId === sessionIdParam
      ? resumeLoad.resume
      : "loading"
    : null;
  const [liveSessionId, setLiveSessionId] = useState<string | null>(
    sessionIdParam,
  );
  const [creating, setCreating] = useState(false);
  const [savedSession, setSavedSession] = useState<{
    session: WorkoutSessionDoc;
    persisted: boolean;
    canRetry?: boolean;
  } | null>(null);
  const [pendingFinish, setPendingFinish] =
    useState<ActiveWorkoutFinishSnapshot | null>(null);
  const [celebrateFinish, setCelebrateFinish] = useState(false);
  const createOnceRef = useRef(false);

  useEffect(() => {
    if (!fetchKey || !planId) return;
    let cancelled = false;
    void getWorkoutPlan(planId).then((res) => {
      if (!cancelled) {
        setPlanLoad({ key: fetchKey, doc: res?.plan ?? null });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [fetchKey, planId]);

  useEffect(() => {
    if (!sessionIdParam) return;
    if (!firebaseReady || !user) return;

    let cancelled = false;
    void getWorkoutSession(sessionIdParam).then(async (res) => {
      if (cancelled) return;
      if (!res) {
        setResumeLoad({ sessionId: sessionIdParam, resume: null });
        return;
      }
      let session = res.session;
      if (session.status === "completed") {
        const saved = await upsertWorkoutSession(res.id, {
          ...session,
          status: "in_progress",
          endedAt: null,
        });
        if (saved) session = saved;
      }
      if (cancelled) return;
      setResumeLoad({
        sessionId: sessionIdParam,
        resume: sessionToResumeBundle(res.id, session),
      });
      setLiveSessionId(res.id);
    });
    return () => {
      cancelled = true;
    };
  }, [sessionIdParam, user, firebaseReady]);

  const planReady = !needsPlanFetch || planLoad?.key === fetchKey;

  /** Where sets, notes and sections come from: carried-over work first, then the template. */
  const sourceLines = useMemo(
    () => [
      ...(carriedLoaded ? (carriedLoad?.lines ?? []) : []),
      ...(needsPlanFetch ? (planLoad?.doc?.lines ?? []) : []),
    ],
    [carriedLoaded, carriedLoad, needsPlanFetch, planLoad],
  );

  const urlExercises = useMemo(() => {
    if (sessionIdParam) return null;
    if (!planReady || !carriedReady) return null;
    return resolveExercisesFromUrl(ids, sourceLines);
  }, [sessionIdParam, planReady, carriedReady, sourceLines, ids]);

  const planDefaults = useMemo(() => {
    const notes: Record<string, string> = {};
    const lines = (urlExercises ?? []).map((exercise) =>
      sourceLines.find((candidate) => candidate.exerciseId === exercise.id),
    );
    const setsByExercise = (urlExercises ?? []).map((exercise, i) => {
      const line = lines[i];
      if (line?.notes) notes[exercise.id] = line.notes;
      const targetSets = Math.max(1, Math.min(99, line?.targetSets ?? 1));
      return Array.from({ length: targetSets }, emptyUiSetRow);
    });
    // Templates can mark exercises as maybes and list alternates for a slot.
    const sections = lines.map((line): LineSection => line?.section ?? "plan");
    const alternates = lines.map((line) =>
      (line?.alternates ?? []).map(exerciseFromAlternate),
    );
    return { notes, setsByExercise, sections, alternates };
  }, [sourceLines, urlExercises]);

  useEffect(() => {
    if (sessionIdParam) return;
    if (urlExercises === null) return;
    if (!firebaseReady || !user) return;
    if (createOnceRef.current) return;
    createOnceRef.current = true;
    setCreating(true);

    const lineIds = urlExercises.map(() => createLineId());
    const startedAtMs = Date.now();
    const snap: ActiveWorkoutFinishSnapshot = {
      title: titleIsCustom ? title : "",
      workoutDate: localDateKeyFromMs(startedAtMs),
      workoutTime: "",
      exercises: urlExercises,
      setsByExercise: planDefaults.setsByExercise,
      workoutNote: "",
      exerciseNotesByExerciseId: planDefaults.notes,
      activeDurationMs: 0,
      sessionStartedAtMs: startedAtMs,
      planId,
      lineIds,
      sections: planDefaults.sections,
      alternatesByExercise: planDefaults.alternates.map((alts) =>
        alts.map(alternateFromExercise),
      ),
    };

    void createInProgressWorkoutSession(snap)
      .then((created) => {
        if (!created) {
          setCreating(false);
          return;
        }
        setLiveSessionId(created.id);
        router.replace(
          `/workout?${QUERY_SESSION}=${encodeURIComponent(created.id)}`,
        );
      })
      .catch(() => {
        setCreating(false);
      });
  }, [
    sessionIdParam,
    urlExercises,
    firebaseReady,
    user,
    title,
    titleIsCustom,
    planId,
    planDefaults,
    router,
  ]);

  const handlePersist = useCallback(
    async (snapshot: ActiveWorkoutFinishSnapshot) => {
      if (!liveSessionId) return;
      const docData = buildWorkoutSessionDoc(snapshot, {
        status: "in_progress",
        endedAt: null,
      });
      try {
        await upsertWorkoutSession(liveSessionId, docData);
      } catch (err) {
        Sentry.captureException(err, { tags: { flow: "workout-autosave" } });
      }
    },
    [liveSessionId],
  );

  const handleFinish = useCallback(
    async (snapshot: ActiveWorkoutFinishSnapshot) => {
      setCelebrateFinish(true);
      const resumePlanId =
        resume && resume !== "loading" ? resume.planId : null;
      const withPlan: ActiveWorkoutFinishSnapshot = {
        ...snapshot,
        planId: resumePlanId ?? planId ?? snapshot.planId,
      };
      setPendingFinish(withPlan);

      // A signed-out user can never persist; that's the only case where the
      // "not saved to your account" messaging is actually true.
      if (!user) {
        setSavedSession({
          session: buildWorkoutSessionDoc(withPlan, {
            status: "completed",
            endedAt: new Date(),
          }),
          persisted: false,
          canRetry: false,
        });
        return;
      }

      // One retry absorbs transient network/auth-token blips so a save
      // doesn't fail (and leave the session stuck in_progress) on the first
      // hiccup.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const saved = await saveCompletedWorkoutSession(
            withPlan,
            liveSessionId,
          );
          if (saved) {
            setSavedSession({ session: saved.doc, persisted: true });
            setPendingFinish(null);
            return;
          }
        } catch (err) {
          Sentry.captureException(err, {
            tags: { flow: "workout-finish", attempt: String(attempt) },
          });
        }
      }
      setSavedSession({
        session: buildWorkoutSessionDoc(withPlan, {
          status: "completed",
          endedAt: new Date(),
        }),
        persisted: false,
        canRetry: true,
      });
    },
    [planId, liveSessionId, resume, user],
  );

  const [leftoverNotice, setLeftoverNotice] = useState<{
    plan: LeftoverPlan;
    failed: boolean;
  } | null>(null);
  const saveLeftovers = useCallback(async (plan: LeftoverPlan) => {
    setLeftoverNotice({ plan, failed: false });
    try {
      await firestoreLeftoverPlanner.save(plan);
    } catch (err) {
      setLeftoverNotice({ plan, failed: true });
      Sentry.captureException(err, { tags: { flow: "finish-leftovers" } });
    }
  }, []);
  const leftoverPlanner = useMemo<LeftoverPlanner | undefined>(
    () =>
      user
        ? {
            listUpcoming: firestoreLeftoverPlanner.listUpcoming,
            save: saveLeftovers,
          }
        : undefined,
    [user, saveLeftovers],
  );

  const handleRetryFinish = useCallback(() => {
    if (!pendingFinish) return;
    setSavedSession(null);
    void handleFinish(pendingFinish);
  }, [pendingFinish, handleFinish]);

  const handleExportDone = useCallback(() => {
    router.push("/");
  }, [router]);

  const handleDiscard = useCallback(async () => {
    if (liveSessionId) {
      try {
        await deleteWorkoutSession(liveSessionId);
      } catch {
        /* still leave the screen */
      }
    }
    router.push("/");
  }, [liveSessionId, router]);

  let main: ReactNode;

  if (savedSession) {
    main = (
      <>
        {leftoverNotice ? (
          <LeftoverNotice
            plan={leftoverNotice.plan}
            failed={leftoverNotice.failed}
            onRetry={() => void saveLeftovers(leftoverNotice.plan)}
          />
        ) : null}
        <WorkoutSavedExport
          session={savedSession.session}
          persisted={savedSession.persisted}
          onRetry={savedSession.canRetry ? handleRetryFinish : undefined}
          onDone={handleExportDone}
        />
      </>
    );
  } else if (sessionIdParam) {
    if (!firebaseReady || !user || resume === "loading") {
      main = (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12">
          <p className="text-sm text-muted-foreground">Loading workout…</p>
          {!user && firebaseReady ? (
            <Link
              href="/login"
              className="inline-flex h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Sign in
            </Link>
          ) : null}
        </div>
      );
    } else if (!resume) {
      main = (
        <div className="flex flex-1 flex-col gap-4 py-2">
          <p className="text-sm text-muted-foreground">
            Could not find this workout.
          </p>
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Back to home
          </Link>
        </div>
      );
    } else {
      main = (
        <WorkoutSessionScreen
          key={resume.sessionId}
          title={resume.title}
          titleIsCustom={resume.titleIsCustom}
          initialWorkoutDate={resume.workoutDate}
          initialWorkoutTime={resume.workoutTime}
          exercises={resume.exercises}
          planId={resume.planId}
          initialLineIds={resume.lineIds}
          initialSetsByExercise={resume.setsByExercise}
          initialSections={resume.sections}
          initialAlternates={resume.alternates}
          initialWorkoutNote={resume.workoutNote}
          initialExerciseNotesById={resume.exerciseNotesById}
          initialActiveDurationMs={resume.activeDurationMs}
          sessionStartedAtMs={resume.sessionStartedAtMs}
          onPersist={handlePersist}
          onFinish={handleFinish}
          leftoverPlanner={leftoverPlanner}
          onDiscard={liveSessionId ? handleDiscard : undefined}
        />
      );
    }
  } else if (needsPlanFetch && !planReady) {
    main = (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12">
        <p className="text-sm text-muted-foreground">Loading workout…</p>
      </div>
    );
  } else if (urlExercises === null) {
    main = (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12">
        <p className="text-sm text-muted-foreground">Loading workout…</p>
      </div>
    );
  } else if (ids.length > 0 && urlExercises.length === 0) {
    main = (
      <div className="flex flex-1 flex-col gap-4 py-2">
        <p className="text-sm text-muted-foreground">
          Could not resolve these exercises. If this template uses custom moves,
          sign in and try starting again from home.
        </p>
        <Link
          href="/"
          className="inline-flex h-11 items-center justify-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground"
        >
          Back to home
        </Link>
      </div>
    );
  } else if (user && firebaseReady && creating) {
    main = (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-12">
        <p className="text-sm text-muted-foreground">Starting workout…</p>
      </div>
    );
  } else {
    main = (
      <WorkoutSessionScreen
        key={liveSessionId ?? `local:${ids.join(",") || "empty"}`}
        title={title}
        titleIsCustom={titleIsCustom}
        exercises={urlExercises}
        planId={planId}
        initialSetsByExercise={planDefaults.setsByExercise}
        initialSections={planDefaults.sections}
        initialAlternates={planDefaults.alternates}
        initialExerciseNotesById={planDefaults.notes}
        onPersist={liveSessionId ? handlePersist : undefined}
        onFinish={handleFinish}
        leftoverPlanner={leftoverPlanner}
        onDiscard={liveSessionId ? handleDiscard : undefined}
      />
    );
  }

  return (
    <>
      {celebrateFinish ? <FinishConfetti /> : null}
      {main}
    </>
  );
}
