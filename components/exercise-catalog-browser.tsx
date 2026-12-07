"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Play } from "lucide-react";
import { ExerciseMusclePeek } from "@/components/exercise-muscle-peek";
import { MuscleFocusPicker } from "@/components/muscle-focus-picker";
import { MuscleTargetDiagram } from "@/components/muscle-target-diagram";
import {
  filterCatalogByMuscle,
  filterCatalogExercises,
  type CatalogExercise,
} from "@/lib/exercise-catalog";
import {
  CATALOG_MUSCLE_FILTERS,
  focusForMuscleGroup,
  muscleGroupLabel,
  muscleTargetSummary,
  type MuscleFocus,
} from "@/lib/exercise-muscle";
import type { MuscleGroup } from "@/lib/progress-types";
import { FavoriteButton } from "@/features/favorites/favorite-button";
import { useFavoriteExercises } from "@/features/favorites/use-favorite-exercises";

export function ExerciseCatalogBrowser() {
  const [query, setQuery] = useState("");
  const [muscleFilter, setMuscleFilter] = useState<MuscleGroup | null>(null);
  const [viewFocus, setViewFocus] = useState<MuscleFocus>("full");
  const [peekExercise, setPeekExercise] = useState<CatalogExercise | null>(
    null,
  );

  const favorites = useFavoriteExercises();
  const [favoritesChip, setFavoritesChip] = useState(false);
  const favoriteIds = favorites?.ids;
  const favoritesOnly = favoritesChip && favoriteIds !== undefined;

  const filtered = useMemo(() => {
    const matches = filterCatalogByMuscle(
      filterCatalogExercises(query),
      muscleFilter,
    );
    return favoritesChip && favoriteIds
      ? matches.filter((ex) => favoriteIds.has(ex.id))
      : matches;
  }, [query, muscleFilter, favoritesChip, favoriteIds]);

  const filterLabel = muscleFilter ? muscleGroupLabel(muscleFilter) : null;
  const isCardioFilter = muscleFilter === "cardio";

  function toggleFilter(group: MuscleGroup) {
    const next = muscleFilter === group ? null : group;
    setMuscleFilter(next);
    setViewFocus(focusForMuscleGroup(next));
  }

  function clearFilter() {
    setMuscleFilter(null);
    setFavoritesChip(false);
    setViewFocus("full");
  }

  return (
    <div className="flex flex-1 flex-col gap-6 pb-10">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-zinc-500">Exercises</p>
          <Link
            href="/"
            className="text-sm font-semibold text-zinc-700 underline-offset-2 hover:underline dark:text-zinc-300"
          >
            Home
          </Link>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
          Exercise catalog
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Crop the body to a region, then tap a muscle to filter the list.
        </p>
      </header>

      <section
        className="rounded-2xl bg-[#0b1220] px-3 py-4"
        aria-label="Muscle map"
      >
        <MuscleTargetDiagram
          primary={isCardioFilter ? undefined : (muscleFilter ?? undefined)}
          focus={viewFocus}
          onSelectGroup={toggleFilter}
          className="bg-transparent"
        />
        <div className="mt-3">
          <MuscleFocusPicker
            value={viewFocus}
            onChange={setViewFocus}
            tone="dark"
          />
        </div>
        <p className="mt-2 text-center text-sm font-medium text-slate-400">
          {isCardioFilter
            ? "Cardio is a full-body effort, not a single muscle group."
            : filterLabel
              ? `${filterLabel} highlighted`
              : "All muscle groups"}
        </p>
      </section>

      <div className="space-y-3">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search (bench, lunge, cable…)"
          className="h-11 w-full rounded-xl border border-zinc-200 bg-white px-3 text-base sm:text-sm text-zinc-900 outline-none placeholder:text-zinc-400 focus:border-zinc-400 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-600"
          aria-label="Search exercises"
        />

        <div
          className="flex gap-2 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="toolbar"
          aria-label="Filter exercises"
        >
          <FilterChip
            label="All"
            selected={muscleFilter === null && !favoritesOnly}
            onClick={clearFilter}
          />
          {favorites ? (
            <FilterChip
              label="Favorites"
              selected={favoritesOnly}
              onClick={() => setFavoritesChip((on) => !on)}
            />
          ) : null}
          {CATALOG_MUSCLE_FILTERS.map((option) => (
            <FilterChip
              key={option.id}
              label={option.label}
              selected={muscleFilter === option.id}
              onClick={() => toggleFilter(option.id)}
            />
          ))}
        </div>
      </div>

      <p className="text-xs font-medium tabular-nums text-zinc-500">
        {filtered.length} {filtered.length === 1 ? "exercise" : "exercises"}
        {favoritesOnly ? " · Favorites" : ""}
        {filterLabel ? ` · ${filterLabel}` : ""}
        {query.trim() ? ` · “${query.trim()}”` : ""}
      </p>

      {favorites?.error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {favorites.error}
        </p>
      ) : null}

      {favoritesOnly && favoriteIds.size === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
          No favorites yet. Tap the star on an exercise to keep it here.
          <button
            type="button"
            onClick={() => {
              setQuery("");
              clearFilter();
            }}
            className="h-11 rounded-lg border border-zinc-200 px-4 text-sm font-semibold text-zinc-900 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-900"
          >
            Browse all exercises
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-zinc-200 px-4 py-8 text-center text-sm text-zinc-500 dark:border-zinc-800">
          No exercises match. Try another search or clear the filters.
        </p>
      ) : (
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {filtered.map((ex) => {
            const targeting = muscleTargetSummary(ex.primary, ex.secondary);
            return (
              <li key={ex.id}>
                <div className="flex min-h-16 w-full items-stretch rounded-xl border border-zinc-200 bg-zinc-50 transition hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700">
                  <button
                    type="button"
                    onClick={() => setPeekExercise(ex)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 py-2.5 text-left active:scale-[0.99]"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-zinc-900 dark:text-zinc-50">
                        {ex.name}
                      </span>
                      {targeting ? (
                        <span className="mt-0.5 block truncate text-xs text-zinc-500">
                          {targeting}
                        </span>
                      ) : ex.primary === "cardio" ? (
                        <span className="mt-0.5 block truncate text-xs text-zinc-500">
                          Cardio
                        </span>
                      ) : null}
                    </span>
                  </button>
                  {favorites ? (
                    <FavoriteButton
                      name={ex.name}
                      selected={favorites.ids.has(ex.id)}
                      onToggle={() => favorites.toggle(ex.id)}
                      className="self-center"
                    />
                  ) : null}
                  <Link
                    href={`/workout?e=${encodeURIComponent(ex.id)}`}
                    className="flex w-11 shrink-0 items-center justify-center border-l border-zinc-200 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:border-zinc-800 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                    aria-label={`Start a workout with ${ex.name}`}
                  >
                    <Play className="size-4" aria-hidden />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ExerciseMusclePeek
        exercise={peekExercise}
        open={Boolean(peekExercise)}
        onClose={() => setPeekExercise(null)}
        startHref={
          peekExercise
            ? `/workout?e=${encodeURIComponent(peekExercise.id)}`
            : undefined
        }
      />
    </div>
  );
}

function FilterChip({
  label,
  selected,
  onClick,
}: {
  label: string;
  selected: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={`inline-flex h-11 shrink-0 items-center rounded-full border px-3 text-xs font-semibold transition ${
        selected
          ? "border-zinc-900 bg-zinc-900 text-white dark:border-zinc-100 dark:bg-zinc-100 dark:text-zinc-900"
          : "border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:border-zinc-700"
      }`}
    >
      {label}
    </button>
  );
}
