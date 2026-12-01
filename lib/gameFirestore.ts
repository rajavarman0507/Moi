import {
  DocumentReference,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  Transaction,
  Unsubscribe,
} from "firebase/firestore";
import { db } from "@/lib/firebase";

export const OFFLINE_MOVE_ERROR = "No connection, try again";

/**
 * Returns true when an error is caused by being offline or unable to reach Firestore.
 */
export function isOfflineOrNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (!err || typeof err !== "object") return false;
  const code = (err as { code?: string }).code;
  const message = String((err as { message?: string }).message || "").toLowerCase();
  return (
    code === "unavailable" ||
    code === "failed-precondition" ||
    code === "aborted" ||
    message.includes("offline") ||
    message.includes("network") ||
    message.includes("client is offline")
  );
}

/**
 * Subscribes to a game document, ignores snapshots older than `versionRef.current`,
 * and atomically initializes the document via `runTransaction` if missing.
 */
export function subscribeToGameDoc<T extends { version?: number }>(
  docRef: DocumentReference,
  versionRef: { current: number },
  buildInitialState: () => T,
  onData: (state: T) => void,
  onOfflineError?: (message: string) => void
): Unsubscribe {
  versionRef.current = 0;
  let initInFlight = false;

  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() as T;
        const incomingVersion = data.version ?? 0;
        // Ignore stale snapshots older than the latest version already seen locally.
        if (incomingVersion < versionRef.current) return;
        versionRef.current = incomingVersion;
        onData(data);
        return;
      }

      if (initInFlight) return;
      initInFlight = true;

      runTransaction(db, async (tx: Transaction) => {
        const current = await tx.get(docRef);
        if (!current.exists()) {
          const initial = buildInitialState();
          tx.set(docRef, {
            ...initial,
            version: 1,
            updatedAt: serverTimestamp(),
          });
        }
      })
        .catch((err) => {
          console.error("Game init transaction error:", err);
          if (onOfflineError && isOfflineOrNetworkError(err)) {
            onOfflineError(OFFLINE_MOVE_ERROR);
          }
        })
        .finally(() => {
          initInFlight = false;
        });
    },
    (err) => {
      console.error("Game onSnapshot error:", err);
      if (onOfflineError && isOfflineOrNetworkError(err)) {
        onOfflineError(OFFLINE_MOVE_ERROR);
      }
    }
  );
}
