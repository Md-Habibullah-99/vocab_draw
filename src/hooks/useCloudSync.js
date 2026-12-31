/**
 * useCloudSync.js
 * ----------------
 * Keeps the learner's words the same on every device signed in to their
 * account. A change here is sent within a couple of seconds; changes from
 * other devices are fetched while the app is on screen.
 *
 * `synced` is the last version this device and the server agreed on. What
 * differs from it is what still has to be sent, so offline changes simply
 * wait. Merging is in shared/syncMerge.js.
 *
 * Why it asks every few seconds instead of keeping a connection open: the
 * backend runs on Vercel's free plan, where open connections use up the
 * monthly allowance and a request that finds nothing new costs almost
 * nothing. It asks most often while another device is in use too, slows down
 * when nobody is using the app and stops when it's not on screen.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import * as api from "../utils/cloudApi";
import {
  CLOUD_KEYS,
  loadCards,
  loadCloudState,
  loadFormatProfiles,
  loadSyncedDeck,
  loadTags,
  newCardId,
  saveCloudState,
  saveSyncedDeck,
} from "../utils/storage";
import { applyChanges, diffDecks, joinDecks } from "../../shared/syncMerge";

const SEND_DELAY_MS = 1500;
const CHECK_MS = 30 * 1000; // in use
const TOGETHER_CHECK_MS = 10 * 1000; // another device sent something in the last ACTIVE_FOR_MS
const IDLE_CHECK_MS = 60 * 1000; // on screen, but untouched for ACTIVE_FOR_MS
const ACTIVE_FOR_MS = 5 * 60 * 1000;
const STOP_AFTER_MS = 60 * 60 * 1000;

const toDeck = ({ cards, tags, formatProfiles }) => ({ cards, tags, formatProfiles });

/**
 * @param {{cards, tags, formatProfiles}} data - current state
 * @param {(deck) => void} replaceDeck - from useFlashcards; saves right away
 */
export function useCloudSync(data, replaceDeck) {
  const [account, setAccount] = useState(loadCloudState); // { email, name, token, deviceId }
  const [busy, setBusy] = useState(null); // "account" | "sync" | "restore" | null
  const [error, setError] = useState(null); // CloudError | null; sign-in errors go to the form instead
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  // See components/ChooseWordsSheet.jsx: { deck, rev, addedCount }
  const [choice, setChoice] = useState(null);

  const dataRef = useRef(data);
  dataRef.current = data;
  const accountRef = useRef(account);
  const choiceRef = useRef(null);
  const errorRef = useRef(null);
  const activeAt = useRef(Date.now());
  const othersAt = useRef(0); // when another device last sent something
  const queueRef = useRef(Promise.resolve());

  const syncedRef = useRef(undefined); // { rev, deck } | null
  if (syncedRef.current === undefined) {
    syncedRef.current = loadSyncedDeck();
    // Words lost from this device's storage must not count as deleted.
    if (data.cards.length === 0) syncedRef.current = null;
  }

  /**
   * Replaces the words here. dataRef moves along at once: the next job may
   * start before React renders, and would mistake the old words for changes.
   */
  const putDeck = useCallback(
    (deck) => {
      replaceDeck(deck);
      dataRef.current = { ...dataRef.current, ...deck };
    },
    [replaceDeck],
  );

  const setSynced = useCallback((synced) => {
    syncedRef.current = synced;
    saveSyncedDeck(synced);
  }, []);

  const updateAccount = useCallback((next) => {
    accountRef.current = { ...accountRef.current, ...next };
    saveCloudState(accountRef.current);
    setAccount(accountRef.current);
  }, []);

  const pickChoice = useCallback((next) => {
    choiceRef.current = next;
    setChoice(next);
  }, []);

  const fail = useCallback((next) => {
    errorRef.current = next;
    setError(next);
  }, []);

  /** Runs one job at a time, in order. `kind` null = in the background. */
  const enqueue = useCallback(
    (kind, job) => {
      const run = async () => {
        if (kind) setBusy(kind);
        try {
          const result = await job();
          fail(null);
          return result;
        } catch (err) {
          const cloudError = err instanceof api.CloudError ? err : new api.CloudError("server", err);
          if (cloudError.code === "server") console.error("Cloud sync failed.", err);
          if (kind !== "account") fail(cloudError);
          throw cloudError;
        } finally {
          if (kind) setBusy(null);
        }
      };
      const result = queueRef.current.then(run);
      queueRef.current = result.catch(() => {});
      return result;
    },
    [fail],
  );

  const pendingChanges = () => syncedRef.current && diffDecks(syncedRef.current.deck, toDeck(dataRef.current));

  /** Makes `deck` (version `rev` on the server) the one on this device. */
  const adopt = useCallback(
    (deck, rev, sent = toDeck(dataRef.current)) => {
      // Keep whatever was changed here while the request was on its way.
      const since = diffDecks(sent, toDeck(dataRef.current));
      // Words first: if the app closes in between, they're just sent again.
      putDeck(since ? applyChanges(deck, since) : deck);
      setSynced({ rev, deck });
    },
    [putDeck, setSynced],
  );

  /** One round trip: sends changes, takes in those of other devices. */
  const syncOnce = useCallback(async () => {
    const { token } = accountRef.current;
    if (!token || choiceRef.current) return;

    if (!syncedRef.current) {
      // This device and the account have not met yet.
      const { rev, deck } = await api.sync(token, { rev: -1 });
      const here = toDeck(dataRef.current);
      if (here.cards.length === 0 && deck.cards.length > 0) {
        adopt(deck, rev, here);
      } else {
        const joined = joinDecks(deck, here, newCardId);
        if (deck.cards.length > 0 && joined.addedCount > 0) {
          pickChoice({ rev, deck, addedCount: joined.addedCount });
          return;
        }
        if (deck.cards.length > 0) putDeck(joined.deck);
        setSynced({ rev, deck });
      }
    }

    const { rev, deck } = syncedRef.current;
    const sent = toDeck(dataRef.current);
    const changes = diffDecks(deck, sent);
    const result = await api.sync(token, { rev, changes: changes || undefined });
    if (accountRef.current.token !== token) return;
    const { email = accountRef.current.email, name = accountRef.current.name } = result;
    if (email !== accountRef.current.email || name !== accountRef.current.name) updateAccount({ email, name });
    if (result.deck) {
      activeAt.current = Date.now(); // another device is in use: keep up with it
      othersAt.current = Date.now();
      adopt(result.deck, result.rev, sent);
    } else if (changes) {
      setSynced({ rev: result.rev, deck: applyChanges(deck, changes) });
    }
    setLastSyncedAt(Date.now());
  }, [adopt, pickChoice, putDeck, setSynced, updateAccount]);

  // ---- In the background ----------------------------------------------

  const syncQuietly = useCallback(() => {
    if (!accountRef.current.token || choiceRef.current || !navigator.onLine) return;
    if (errorRef.current?.code === "signin") return; // only signing in helps
    enqueue(null, syncOnce).catch(() => {}); // kept in `error`, tried again later
  }, [enqueue, syncOnce]);

  const { cards, tags, formatProfiles } = data;
  useEffect(() => {
    if (!api.isCloudAvailable || !account.token) return undefined;
    const timer = setTimeout(() => {
      if (!syncedRef.current || pendingChanges()) syncQuietly();
    }, SEND_DELAY_MS);
    return () => clearTimeout(timer);
  }, [cards, tags, formatProfiles, account.token, syncQuietly]);

  useEffect(() => {
    if (!api.isCloudAvailable || !account.token) return undefined;
    let timer;
    let checkedAt = 0;
    const check = () => {
      checkedAt = Date.now();
      syncQuietly();
    };
    const tick = () => {
      const idleFor = Date.now() - activeAt.current;
      const checkEvery = Date.now() - othersAt.current < ACTIVE_FOR_MS ? TOGETHER_CHECK_MS : CHECK_MS;
      const wait = idleFor < ACTIVE_FOR_MS && !errorRef.current ? checkEvery : IDLE_CHECK_MS;
      if (document.visibilityState === "visible" && idleFor < STOP_AFTER_MS && Date.now() - checkedAt >= wait) check();
    };
    const onActivity = () => {
      const wasIdle = Date.now() - activeAt.current > ACTIVE_FOR_MS;
      activeAt.current = Date.now();
      if (wasIdle) check();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        activeAt.current = Date.now();
        check();
      } else if (pendingChanges()) {
        syncQuietly(); // last chance before the phone puts the app to sleep
      }
    };
    check();
    timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", check);
    window.addEventListener("pointerdown", onActivity);
    window.addEventListener("keydown", onActivity);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", check);
      window.removeEventListener("pointerdown", onActivity);
      window.removeEventListener("keydown", onActivity);
    };
  }, [account.token, syncQuietly]);

  // Another tab of this browser synced, signed in or signed out.
  useEffect(() => {
    const onStorage = (event) => {
      if (event.key === CLOUD_KEYS.SYNCED) {
        syncedRef.current = loadSyncedDeck();
        dataRef.current = { cards: loadCards(), tags: loadTags(), formatProfiles: loadFormatProfiles() };
      } else if (event.key === CLOUD_KEYS.ACCOUNT) {
        accountRef.current = loadCloudState();
        setAccount(accountRef.current);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // ---- Actions. All of them reject with a CloudError. -------------------

  /** `request` is api.signIn, signUp or resetPassword. Resolves to what it answered. */
  const connect = useCallback(
    (request) =>
      enqueue("account", async () => {
        const result = await request();
        const { email, name = "", token } = result;
        // Signing in again to the same account keeps unsent changes apart.
        if (email !== accountRef.current.email) setSynced(null);
        updateAccount({ email, name, token });
        return result;
      }),
    [enqueue, setSynced, updateAccount],
  );
  const signIn = useCallback((email, password) => connect(() => api.signIn(email, password)), [connect]);
  const signUp = useCallback(
    (email, password, fresh) => connect(() => api.signUp(email, password, fresh)),
    [connect],
  );
  const resetPassword = useCallback(
    (email, code, password) => connect(() => api.resetPassword(email, code, password)),
    [connect],
  );

  const forgetAccount = useCallback(() => {
    pickChoice(null);
    setSynced(null);
    setLastSyncedAt(null);
    updateAccount({ email: null, name: "", token: null });
  }, [pickChoice, setSynced, updateAccount]);

  /** Signs out. The words stay here and in the account. */
  const signOut = useCallback(
    () =>
      enqueue("account", async () => {
        const { token } = accountRef.current;
        if (pendingChanges()) await syncOnce().catch(() => {});
        await api.signOut(token).catch(() => {}); // works offline too
        forgetAccount();
      }),
    [enqueue, forgetAccount, syncOnce],
  );

  /** Signs out the other devices; this one stays signed in. */
  const changePassword = useCallback(
    (password, newPassword) =>
      enqueue("account", () => api.changePassword(accountRef.current.token, password, newPassword)),
    [enqueue],
  );

  const changeEmail = useCallback(
    (password, newEmail) =>
      enqueue("account", async () => {
        const { email } = await api.changeEmail(accountRef.current.token, password, newEmail);
        updateAccount({ email });
      }),
    [enqueue, updateAccount],
  );

  const changeName = useCallback(
    (newName) =>
      enqueue("account", async () => {
        const { name } = await api.changeName(accountRef.current.token, newName);
        updateAccount({ name });
      }),
    [enqueue, updateAccount],
  );

  // Neither touches the words, so they needn't wait for a sync.
  const accountInfo = useCallback(() => api.accountInfo(accountRef.current.token), []);
  const signOutDevices = useCallback((id) => api.signOutDevices(accountRef.current.token, id), []);

  /** Resolves to { recoveryCode }. The old one stops working. */
  const newRecoveryCode = useCallback(
    (password) => enqueue("account", () => api.newRecoveryCode(accountRef.current.token, password)),
    [enqueue],
  );

  /** Deletes the account; signing in within 30 days brings it back. Words on this device stay. */
  const deleteAccount = useCallback(
    (password) =>
      enqueue("account", async () => {
        await api.deleteAccount(accountRef.current.token, password);
        forgetAccount();
      }),
    [enqueue, forgetAccount],
  );

  /** Puts this device's words among the earlier copies, before replacing them. */
  const saveCopy = async () => {
    const { token, deviceId } = accountRef.current;
    const deck = toDeck(dataRef.current);
    if (deck.cards.length > 0) await api.saveBackup(token, { data: deck, deviceId: `${deviceId}-restore` });
  };

  /** Answers `choice`: add this device's words to the account, or drop them. */
  const resolveChoice = useCallback(
    (addWords) =>
      enqueue("sync", async () => {
        const { deck, rev } = choiceRef.current;
        if (!addWords) await saveCopy();
        putDeck(addWords ? joinDecks(deck, toDeck(dataRef.current), newCardId).deck : deck);
        setSynced({ rev, deck });
        pickChoice(null);
        await syncOnce();
      }),
    [enqueue, pickChoice, putDeck, setSynced, syncOnce],
  );

  const syncNow = useCallback(() => enqueue("sync", syncOnce), [enqueue, syncOnce]);
  const listCopies = useCallback(
    () => enqueue("restore", () => api.listBackups(accountRef.current.token)),
    [enqueue],
  );

  /** Goes back to an earlier copy, on all devices. Resolves to an undo function. */
  const restore = useCallback(
    (id) =>
      enqueue("restore", async () => {
        const restored = await api.readBackup(accountRef.current.token, id);
        const before = toDeck(dataRef.current);
        await saveCopy();
        putDeck(restored);
        return () => putDeck(before);
      }),
    [enqueue, putDeck],
  );

  return {
    available: api.isCloudAvailable,
    email: account.email,
    name: account.name,
    busy,
    error,
    lastSyncedAt,
    choice,
    signIn,
    signUp,
    resetPassword,
    signOut,
    changePassword,
    changeEmail,
    changeName,
    accountInfo,
    signOutDevices,
    newRecoveryCode,
    deleteAccount,
    resolveChoice,
    syncNow,
    listCopies,
    restore,
  };
}
