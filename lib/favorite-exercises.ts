/**
 * Favorite exercises: catalog ids the user starred. Stored as one doc at
 * `users/{uid}/settings/favorites`, shared with the mobile app. Pure helpers;
 * reads and writes live in `lib/favorite-exercises-repository.ts`.
 */
import {
  canonicalExerciseId,
  getCatalogExerciseById,
  resolveCatalogExercises,
  retiredIdsFor,
  type CatalogExercise,
} from "@/lib/exercise-catalog";

/** Matches the `exerciseIds.size()` limit in firestore.rules. */
export const MAX_FAVORITES = 300;

/** Stored ids, oldest star first. Retired ids map to the kept one; unknown ids are skipped. */
export function parseFavoriteIds(
  data: Record<string, unknown> | undefined,
): string[] {
  const raw = data?.exerciseIds;
  if (!Array.isArray(raw)) return [];
  const ids = raw
    .filter((id): id is string => typeof id === "string")
    .map(canonicalExerciseId)
    .filter((id) => getCatalogExerciseById(id) !== undefined);
  return [...new Set(ids)];
}

/** Only catalog exercises can be favorites: custom moves have no shared id to point at. */
export function canFavorite(exercise: CatalogExercise): boolean {
  return getCatalogExerciseById(exercise.id) !== undefined;
}

/** Every stored spelling of an exercise id, so unstarring also clears a retired one. */
export function storedIdsFor(exerciseId: string): string[] {
  const kept = canonicalExerciseId(exerciseId);
  return [kept, ...retiredIdsFor(kept)];
}

export function favoriteExercises(ids: ReadonlySet<string>): CatalogExercise[] {
  return resolveCatalogExercises([...ids]).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}
