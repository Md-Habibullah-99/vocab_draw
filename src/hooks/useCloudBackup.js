/**
 * useCloudBackup.js
 * ------------------
 * Backs the learner's words up to their account on the backup server and
 * restores them, for example on a new phone.
 *
 * What a backup is never allowed to do is destroy a better one, so:
 *  - each device writes only its own backups, one per day; the server
 *    (api/index.js) keeps the last 7 of them;
 *  - an empty deck is never backed up;
 *  - losing more than half of the words within a day starts a new backup;
 *  - before a restore, unsaved words on this device are backed up.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../utils/cloudApi";
import { loadCloudState, saveCloudState } from "../utils/storage";

const AUTO_DELAY_MS = 8000;

/** Tells whether anything changed since the last backup (cyrb53). */
function fingerprint(data) {
  const text = JSON.stringify([data.cards, data.tags, data.formatProfiles, data.settings]);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const localDay = () => new Date().toDateString();
const SIGNED_OUT = { email: null, token: null, latest: null, fingerprint: null, lastBackupAt: null };

/**
 * @param {{cards, tags, formatProfiles, settings, history}} data - current state
 * @param {(data) => void} replaceAll - from useFlashcards
 */
export function useCloudBackup(data, replaceAll) {
  // { email, token, auto, deviceId, lastBackupAt, fingerprint, latest: {id, day, words} }
  const [state, setState] = useState(loadCloudState);
  const [busy, setBusy] = useState(null); // "account" | "backup" | "restore" | null
  const [error, setError] = useState(null); // CloudError | null; sign-in errors go to the form instead

  const dataRef = useRef(data);
  dataRef.current = data;
  const stateRef = useRef(state);
  const queueRef = useRef(Promise.resolve());

  const update = useCallback((patch) => {
    stateRef.current = { ...stateRef.current, ...patch };
    saveCloudState(stateRef.current);
    setState(stateRef.current);
  }, []);

  /** Runs one job at a time, so two backups can't race. */
  const enqueue = useCallback((kind, job) => {
    const run = async () => {
      setBusy(kind);
      try {
        const result = await job();
        setError(null);
        return result;
      } catch (err) {
        const cloudError = err instanceof api.CloudError ? err : new api.CloudError("server", err);
        if (cloudError.code === "server") console.error("Cloud backup failed.", err);
        if (kind !== "account") setError(cloudError);
        throw cloudError;
      } finally {
        setBusy(null);
      }
    };
    const result = queueRef.current.then(run);
    queueRef.current = result.catch(() => {});
    return result;
  }, []);

  const isUnsaved = () =>
    dataRef.current.cards.length > 0 && fingerprint(dataRef.current) !== stateRef.current.fingerprint;

  const writeSnapshot = useCallback(async () => {
    const { token, deviceId, latest } = stateRef.current;
    const { cards, tags, formatProfiles, settings } = dataRef.current;
    if (cards.length === 0) throw new api.CloudError("empty");

    const data = { cards, tags, formatProfiles, settings };
    const canUpdate = latest && latest.day === localDay() && cards.length >= latest.words / 2;
    const saved = await api.saveBackup(token, { id: canUpdate ? latest.id : undefined, data, deviceId }).catch((err) => {
      if (canUpdate && err.code === "missing") return api.saveBackup(token, { data, deviceId });
      throw err;
    });
    update({
      lastBackupAt: saved.savedAt,
      fingerprint: fingerprint(data),
      latest: { id: saved.id, day: localDay(), words: cards.length },
    });
  }, [update]);

  // ---- Automatic backup: shortly after a change, and on leaving the app ----

  const autoBackup = useCallback(() => {
    const { token, auto } = stateRef.current;
    if (!token || !auto || !navigator.onLine || !isUnsaved()) return;
    enqueue("backup", async () => {
      // Things may have changed while this waited its turn.
      if (stateRef.current.token && stateRef.current.auto && isUnsaved()) await writeSnapshot();
    }).catch(() => {}); // kept in `error`; retried on the next trigger
  }, [enqueue, writeSnapshot]);

  const { cards, tags, formatProfiles, settings } = data;
  useEffect(() => {
    if (!api.isCloudAvailable || !state.token || !state.auto) return undefined;
    const timer = setTimeout(autoBackup, AUTO_DELAY_MS);
    return () => clearTimeout(timer);
  }, [cards, tags, formatProfiles, settings, state.token, state.auto, autoBackup]);

  useEffect(() => {
    if (!api.isCloudAvailable) return undefined;
    document.addEventListener("visibilitychange", autoBackup);
    window.addEventListener("online", autoBackup);
    return () => {
      document.removeEventListener("visibilitychange", autoBackup);
      window.removeEventListener("online", autoBackup);
    };
  }, [autoBackup]);

  // ---- Actions. All of them reject with a CloudError. ----

  /**
   * Signs in with the result of `request`: api.signIn, signUp or
   * resetPassword. Resolves to { backups, recoveryCode }: what's already in
   * the account, and the new recovery code if one was issued.
   */
  const connect = useCallback(
    (request) =>
      enqueue("account", async () => {
        const { email, token, recoveryCode } = await request();
        update({ ...SIGNED_OUT, email, token });
        // Signed in by now, and a new recovery code must be shown regardless.
        const backups = await api.listBackups(token).catch(() => []);
        return { backups, recoveryCode };
      }),
    [enqueue, update],
  );

  const signIn = useCallback((email, password) => connect(() => api.signIn(email, password)), [connect]);
  const signUp = useCallback((email, password) => connect(() => api.signUp(email, password)), [connect]);
  const resetPassword = useCallback(
    (email, code, password) => connect(() => api.resetPassword(email, code, password)),
    [connect],
  );

  /** Signs out. Backups stay in the account. */
  const signOut = useCallback(
    () =>
      enqueue("account", async () => {
        await api.signOut(stateRef.current.token).catch(() => {}); // works offline too
        update(SIGNED_OUT);
      }),
    [enqueue, update],
  );

  /** Deletes the account and its backups. Words on this device stay. */
  const deleteAccount = useCallback(
    (password) =>
      enqueue("account", async () => {
        await api.deleteAccount(stateRef.current.token, password);
        update(SIGNED_OUT);
      }),
    [enqueue, update],
  );

  const backUpNow = useCallback(() => enqueue("backup", writeSnapshot), [enqueue, writeSnapshot]);
  const list = useCallback(() => enqueue("restore", () => api.listBackups(stateRef.current.token)), [enqueue]);

  /** Replaces what's on this device. Resolves to a function that undoes it. */
  const restore = useCallback(
    (id) =>
      enqueue("restore", async () => {
        const restored = await api.readBackup(stateRef.current.token, id);
        if (isUnsaved()) {
          update({ latest: null }); // a new one: today's may be the one being restored
          await writeSnapshot();
        }
        const before = dataRef.current;
        replaceAll({ ...restored, history: [] });
        update({ latest: null, fingerprint: fingerprint(restored) });
        return () => replaceAll(before);
      }),
    [enqueue, replaceAll, update, writeSnapshot],
  );

  const setAuto = useCallback((auto) => update({ auto }), [update]);

  return {
    available: api.isCloudAvailable,
    email: state.email,
    auto: state.auto,
    lastBackupAt: state.lastBackupAt,
    busy,
    error,
    signIn,
    signUp,
    resetPassword,
    signOut,
    deleteAccount,
    backUpNow,
    list,
    restore,
    setAuto,
  };
}
