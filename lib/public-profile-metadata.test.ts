import { describe, expect, it } from "vitest";
import { publicProfileMetadata } from "@/lib/public-profile-metadata";
import type { PublicProfileDoc } from "@/lib/public-profile-types";

const TODAY = "2026-12-17"; // a Thursday

function profile(extra: Partial<PublicProfileDoc> = {}): PublicProfileDoc {
  return {
    displayName: "Alice Smith",
    profilePublic: true,
    currentStreak: 4,
    workoutsThisWeek: 3,
    lastWorkoutDateKey: "2026-12-16",
    activityByDay: {},
    updatedAt: new Date("2026-12-16T12:00:00Z"),
    ...extra,
  };
}

describe("publicProfileMetadata", () => {
  it("previews a public profile with first name, streak and week count", () => {
    const meta = publicProfileMetadata(profile(), TODAY);
    expect(meta.title).toBe("Alice's progress");
    expect(meta.description).toBe(
      "4-day streak · 3 workouts this week on Built Daily.",
    );
    expect(meta.openGraph?.title).toBe("Alice's progress");
    expect(JSON.stringify(meta)).not.toContain("Smith");
  });

  it("counts a stale week as zero, like the page does", () => {
    const meta = publicProfileMetadata(
      profile({ currentStreak: 0, lastWorkoutDateKey: "2026-12-01" }),
      TODAY,
    );
    expect(meta.description).toBe("0 workouts this week on Built Daily.");
  });

  it("gives private and missing profiles the same generic preview", () => {
    const missing = publicProfileMetadata(null, TODAY);
    const hidden = publicProfileMetadata(
      profile({ profilePublic: false }),
      TODAY,
    );
    expect(hidden).toEqual(missing);
    expect(JSON.stringify(hidden)).not.toContain("Alice");
    expect(hidden.openGraph).toBeUndefined();
  });

  it("keeps profiles out of search results", () => {
    expect(publicProfileMetadata(profile(), TODAY).robots).toEqual({
      index: false,
      follow: false,
    });
    expect(publicProfileMetadata(null, TODAY).robots).toEqual({
      index: false,
      follow: false,
    });
  });
});
