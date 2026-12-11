import { onAuthStateChanged } from "firebase/auth";
import {
  arrayRemove,
  arrayUnion,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
} from "firebase/firestore";
import { parseFavoriteIds, storedIdsFor } from "@/lib/favorite-exercises";
import { getFirebaseAuth, getFirestoreDb } from "@/lib/firebase";

function favoritesRef(uid: string) {
  const db = getFirestoreDb();
  return db ? doc(db, "users", uid, "settings", "favorites") : null;
}

/** Live favorite ids for whoever is signed in; null while signed out. */
export function subscribeFavoriteExerciseIds(
  onIds: (ids: string[] | null) => void,
): () => void {
  const auth = getFirebaseAuth();
  if (!auth) return () => {};
  let stopDoc = () => {};
  const stopAuth = onAuthStateChanged(auth, (user) => {
    stopDoc();
    stopDoc = () => {};
    onIds(null);
    const ref = user ? favoritesRef(user.uid) : null;
    if (!ref) return;
    stopDoc = onSnapshot(
      ref,
      (snap) => onIds(parseFavoriteIds(snap.data())),
      () => onIds(null),
    );
  });
  return () => {
    stopDoc();
    stopAuth();
  };
}

/** Star or unstar one exercise. Rejects if the server refuses the write. */
export async function setFavoriteExercise(
  exerciseId: string,
  favorite: boolean,
): Promise<void> {
  const uid = getFirebaseAuth()?.currentUser?.uid;
  const ref = uid ? favoritesRef(uid) : null;
  if (!ref) throw new Error("Not signed in");
  const ids = storedIdsFor(exerciseId);
  // Union / remove rather than writing the list, so two devices can't undo each other.
  await setDoc(
    ref,
    {
      exerciseIds: favorite ? arrayUnion(ids[0]) : arrayRemove(...ids),
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );
}
