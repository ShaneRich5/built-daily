import { describe, expect, it } from "vitest";
import {
  canFavorite,
  favoriteExercises,
  parseFavoriteIds,
  storedIdsFor,
} from "@/lib/favorite-exercises";

describe("favorite exercises", () => {
  it("reads a missing or malformed doc as no favorites", () => {
    expect(parseFavoriteIds(undefined)).toEqual([]);
    expect(parseFavoriteIds({ exerciseIds: "bench" })).toEqual([]);
  });

  it("maps retired ids, drops repeats and skips unknown ids", () => {
    expect(
      parseFavoriteIds({
        exerciseIds: [
          "bench",
          "adductor-machine",
          "hip-adduction-machine",
          "not-in-this-catalog",
          7,
        ],
      }),
    ).toEqual(["bench", "hip-adduction-machine"]);
  });

  it("unstars an exercise under its retired id too", () => {
    expect(storedIdsFor("hip-adduction-machine")).toEqual([
      "hip-adduction-machine",
      "adductor-machine",
    ]);
    expect(storedIdsFor("bench")).toEqual(["bench"]);
  });

  it("lists favorites by name and leaves custom moves out", () => {
    const names = favoriteExercises(new Set(["squat", "bench"])).map(
      (ex) => ex.name,
    );
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(names).toHaveLength(2);
    expect(
      canFavorite({ id: "custom-1", name: "Mine", metric: "bodyweight_reps" }),
    ).toBe(false);
  });
});
