"use client";

import * as Sentry from "@sentry/nextjs";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MAX_FAVORITES } from "@/lib/favorite-exercises";
import {
  setFavoriteExercise,
  subscribeFavoriteExerciseIds,
} from "@/lib/favorite-exercises-repository";

export type FavoritesController = {
  ids: ReadonlySet<string>;
  toggle: (exerciseId: string) => void;
  /** Set when the last star didn't save. */
  error: string | null;
};

/**
 * The signed-in user's starred exercises, or null when signed out or still
 * loading. Firestore shows a star right away and takes it back if the save fails.
 */
export function useFavoriteExercises(): FavoritesController | null {
  const [list, setList] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => subscribeFavoriteExerciseIds(setList), []);

  const ids = useMemo(() => (list ? new Set(list) : null), [list]);

  const toggle = useCallback(
    (exerciseId: string) => {
      if (!ids) return;
      const favorite = !ids.has(exerciseId);
      if (favorite && ids.size >= MAX_FAVORITES) {
        setError(`You can keep up to ${MAX_FAVORITES} favorites.`);
        return;
      }
      setError(null);
      setFavoriteExercise(exerciseId, favorite).catch((err) => {
        setError("Couldn’t save that favorite. Try again.");
        Sentry.captureException(err, { tags: { flow: "favorite-exercise" } });
      });
    },
    [ids],
  );

  return useMemo(
    () => (ids ? { ids, toggle, error } : null),
    [ids, toggle, error],
  );
}
