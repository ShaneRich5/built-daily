import {
  getAdminFirestore,
  isFirebaseAdminConfigured,
} from "@/lib/firebase-admin";
import { firestoreToPublicProfileDoc } from "@/lib/public-profile-mapper";
import type { PublicProfileDoc } from "@/lib/public-profile-types";

/**
 * Server-side read of `publicProfiles/{uid}` for link previews. Returns the
 * profile only when it is public; null when it's private, missing, the id
 * is malformed, or Admin credentials aren't configured (previews then fall
 * back to the generic text). Never throws: a preview must not break the page.
 */
export async function getPublicProfileForPreview(
  userId: string,
): Promise<PublicProfileDoc | null> {
  if (!userId || userId.length > 128 || userId.includes("/")) return null;
  if (!isFirebaseAdminConfigured()) return null;
  try {
    const snap = await getAdminFirestore()
      .collection("publicProfiles")
      .doc(userId)
      .get();
    if (!snap.exists) return null;
    const profile = firestoreToPublicProfileDoc(
      snap.data() as Record<string, unknown>,
    );
    return profile?.profilePublic ? profile : null;
  } catch (err) {
    console.error("public profile preview read failed:", err);
    return null;
  }
}
