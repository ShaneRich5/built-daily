import type { Metadata } from "next";
import { effectiveWorkoutsThisWeek } from "@/lib/public-profile-mapper";
import type { PublicProfileDoc } from "@/lib/public-profile-types";

/**
 * Link-preview metadata for `/u/[userId]` (iMessage, Slack, WhatsApp read
 * these server-side; they never run the client page).
 *
 * Only what the public page itself shows: first name, streak and this
 * week's count. A missing or private profile gets the same generic preview
 * as an unknown id, so a preview never reveals that an account exists.
 *
 * Profiles are shared by link, not discovered by search: always noindex.
 */
export function firstNameFromDisplayName(displayName: string): string {
  return displayName.trim().split(/\s+/)[0] ?? "";
}

const NO_INDEX = { index: false, follow: false } as const;

export function publicProfileMetadata(
  profile: PublicProfileDoc | null,
  todayKey: string,
): Metadata {
  if (!profile || !profile.profilePublic) {
    return {
      title: "Profile",
      description: "Public consistency snapshot on Built Daily.",
      robots: NO_INDEX,
    };
  }

  const firstName = firstNameFromDisplayName(profile.displayName);
  const title = firstName ? `${firstName}'s progress` : "Progress";
  const thisWeek = effectiveWorkoutsThisWeek(profile, todayKey);
  const parts = [
    profile.currentStreak > 0 ? `${profile.currentStreak}-day streak` : null,
    `${thisWeek} ${thisWeek === 1 ? "workout" : "workouts"} this week`,
  ].filter(Boolean);
  const description = `${parts.join(" · ")} on Built Daily.`;

  return {
    title,
    description,
    robots: NO_INDEX,
    openGraph: { title, description, type: "profile" },
    twitter: { card: "summary", title, description },
  };
}
