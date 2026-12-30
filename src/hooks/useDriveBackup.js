/**
 * useDriveBackup.js
 * ------------------
 * Backs the learner's words up to their own Google Drive and restores
 * them, for example on a new phone.
 *
 * What a backup is never allowed to do is destroy a better one, so:
 *  - each device writes only its own files, one per day, and keeps the
 *    last KEEP_PER_DEVICE of them;
 *  - an empty deck is never backed up;
 *  - losing more than half of the words within a day starts a new file;
 *  - before a restore, unsaved words on this device are backed up.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { DriveError, forgetToken, getDeviceName, getToken, isDriveAvailable } from "../utils/driveAuth";
import { deleteBackup, fetchEmail, listBackups, readBackup, writeBackup } from "../utils/driveBackup";
import { loadDriveState, saveDriveState } from "../utils/storage";

const AUTO_DELAY_MS = 8000;
const KEEP_PER_DEVICE = 7;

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
const asDriveError = (err) => (err instanceof DriveError ? err : new DriveError("other", err));

/**
 * @param {{cards, tags, formatProfiles, settings, history}} data - current state
 * @param {(data) => void} replaceAll - from useFlashcards
 */
export function useDriveBackup(data, replaceAll) {
  // { email, auto, deviceId, lastBackupAt, fingerprint, file: {id, day, words} }
  const [state, setState] = useState(loadDriveState);
  const [busy, setBusy] = useState(null); // "signin" | "backup" | "restore" | null
  const [error, setError] = useState(null); // DriveError | null

  const dataRef = useRef(data);
  dataRef.current = data;
  const stateRef = useRef(state);
  const queueRef = useRef(Promise.resolve());

  const update = useCallback((patch) => {
    stateRef.current = { ...stateRef.current, ...patch };
    saveDriveState(stateRef.current);
    setState(stateRef.current);
  }, []);

  /** Runs one Drive job at a time, so two backups can't race. */
  const enqueue = useCallback((kind, job) => {
    const run = async () => {
      setBusy(kind);
      try {
        const result = await job();
        setError(null);
        return result;
      } catch (err) {
        const driveError = asDriveError(err);
        if (driveError.code === "other") console.error("Drive backup failed.", err.cause || err);
        setError(driveError);
        throw driveError;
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

  const writeSnapshot = useCallback(
    async (interactive) => {
      const { email, deviceId, file } = stateRef.current;
      const { cards, tags, formatProfiles, settings } = dataRef.current;
      if (cards.length === 0) throw new DriveError("empty");

      const auth = { account: email, interactive };
      const snapshot = { cards, tags, formatProfiles, settings };
      const canUpdate = file && file.day === localDay() && cards.length >= file.words / 2;
      const backup = { data: snapshot, device: await getDeviceName(), deviceId };

      let written;
      let isNew = !canUpdate;
      if (canUpdate) {
        try {
          written = await writeBackup(auth, { ...backup, fileId: file.id });
        } catch (err) {
          if (err.code !== "missing") throw err;
          isNew = true;
        }
      }
      if (isNew) written = await writeBackup(auth, backup);

      update({
        lastBackupAt: written.savedAt,
        fingerprint: fingerprint(snapshot),
        file: { id: written.id, day: localDay(), words: cards.length },
      });

      if (isNew) {
        // Failing to tidy up doesn't make the backup any less saved.
        try {
          const own = (await listBackups(auth)).filter((b) => b.deviceId === deviceId && b.id !== written.id);
          for (const old of own.slice(KEEP_PER_DEVICE - 1)) await deleteBackup(auth, old.id);
        } catch (err) {
          console.warn("Couldn't remove old backups.", err);
        }
      }
    },
    [update],
  );

  // ---- Automatic backup: shortly after a change, and on leaving the app ----

  const autoBackup = useCallback(() => {
    const { email, auto } = stateRef.current;
    if (!email || !auto || !navigator.onLine || !isUnsaved()) return;
    enqueue("backup", async () => {
      // Things may have changed while this waited its turn.
      if (stateRef.current.email && stateRef.current.auto && isUnsaved()) await writeSnapshot(false);
    }).catch(() => {}); // kept in `error`; retried on the next trigger
  }, [enqueue, writeSnapshot]);

  const { cards, tags, formatProfiles, settings } = data;
  useEffect(() => {
    if (!isDriveAvailable || !state.email || !state.auto) return undefined;
    const timer = setTimeout(autoBackup, AUTO_DELAY_MS);
    return () => clearTimeout(timer);
  }, [cards, tags, formatProfiles, settings, state.email, state.auto, autoBackup]);

  useEffect(() => {
    if (!isDriveAvailable) return undefined;
    document.addEventListener("visibilitychange", autoBackup);
    window.addEventListener("online", autoBackup);
    return () => {
      document.removeEventListener("visibilitychange", autoBackup);
      window.removeEventListener("online", autoBackup);
    };
  }, [autoBackup]);

  // ---- Actions. All of them reject with a DriveError. ----

  /** Signs in. Resolves to the backups already in that account. */
  const signIn = useCallback(
    () =>
      enqueue("signin", async () => {
        const token = await getToken({ interactive: true });
        try {
          const email = await fetchEmail({ knownToken: token });
          const backups = await listBackups({ knownToken: token });
          update({ email, file: null, fingerprint: null, lastBackupAt: null });
          return backups;
        } catch (err) {
          await forgetToken(token);
          throw err;
        }
      }),
    [enqueue, update],
  );

  /** Signs out. Backups stay in Drive. */
  const signOut = useCallback(async () => {
    await queueRef.current;
    await forgetToken();
    setError(null);
    update({ email: null, file: null, fingerprint: null, lastBackupAt: null });
  }, [update]);

  const backUpNow = useCallback(() => enqueue("backup", () => writeSnapshot(true)), [enqueue, writeSnapshot]);

  const list = useCallback(
    () => enqueue("restore", () => listBackups({ account: stateRef.current.email, interactive: true })),
    [enqueue],
  );

  /** Replaces what's on this device. Resolves to a function that undoes it. */
  const restore = useCallback(
    (fileId) =>
      enqueue("restore", async () => {
        const restored = await readBackup({ account: stateRef.current.email, interactive: true }, fileId);
        if (isUnsaved()) {
          update({ file: null }); // a new file: today's may be the one being restored
          await writeSnapshot(true);
        }
        const before = dataRef.current;
        replaceAll({ ...restored, history: [] });
        update({ file: null, fingerprint: fingerprint(restored) });
        return () => replaceAll(before);
      }),
    [enqueue, replaceAll, update, writeSnapshot],
  );

  const setAuto = useCallback((auto) => update({ auto }), [update]);

  return {
    available: isDriveAvailable,
    email: state.email,
    auto: state.auto,
    lastBackupAt: state.lastBackupAt,
    busy,
    error,
    signIn,
    signOut,
    backUpNow,
    list,
    restore,
    setAuto,
  };
}
