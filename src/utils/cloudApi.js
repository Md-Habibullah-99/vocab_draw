/**
 * cloudApi.js
 * ------------
 * Talks to the backend (api/index.js), which keeps accounts and
 * words in MongoDB. On Vercel it's at the website's own address; the
 * Android app needs that address as VITE_API_URL at build time (see README).
 * Otherwise accounts aren't offered. The database password never gets here.
 */
import { migrateCard } from "./storage.js";
import { BUILT_IN_TAGS } from "./categoryTree.js";

const API_URL = (import.meta.env.VITE_API_URL || "").trim().replace(/\/+$/, "");
const MAX_BYTES = 4 * 1000 * 1000; // the server's limit is a little higher
const TIMEOUT_MS = 40000;

export const isCloudAvailable = !!API_URL || __SAME_ORIGIN_API__;

const MESSAGES = {
  signin: "Please sign in again to continue syncing.",
  bad_email: "That doesn't look like an email address.",
  weak_password: "Use a password of at least 8 characters.",
  email_taken: "There's already an account with this email. Sign in instead.",
  wrong_password: "The email or password isn't right.",
  wrong_code: "The email or recovery code isn't right.",
  too_many_attempts: "Too many attempts. Please wait 15 minutes and try again.",
  network: "No connection to the server. Your changes are kept here and will sync later.",
  missing: "That backup no longer exists.",
  invalid: "This backup can't be read.",
  empty: "There are no words to save yet.",
  too_large: "Your word list is too large to sync. Use Export to back it up.",
  server: "The server has a problem. Please try again later.",
};

/** `code` is a key of MESSAGES; `message` is ready to show. */
export class CloudError extends Error {
  constructor(code, cause) {
    super(MESSAGES[code] || MESSAGES.server, { cause });
    this.code = MESSAGES[code] ? code : "server";
  }
}

async function call(action, body = {}, token = "") {
  let response;
  try {
    response = await fetch(`${API_URL}/api`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
      body: JSON.stringify({ action, ...body }),
      signal: AbortSignal.timeout?.(TIMEOUT_MS),
    });
  } catch (err) {
    throw new CloudError("network", err);
  }
  const result = await response.json().catch(() => null);
  if (response.status === 413) throw new CloudError("too_large");
  if (!response.ok || !result) throw new CloudError(result?.error || "server");
  return result;
}

/** Both resolve to { email, token, recoveryCode }. */
export const signUp = (email, password) => call("signUp", { email, password });
export const resetPassword = (email, recoveryCode, password) =>
  call("resetPassword", { email, recoveryCode, password });

/** @returns {Promise<{email: string, token: string}>} */
export const signIn = (email, password) => call("signIn", { email, password });
export const signOut = (token) => call("signOut", {}, token);
export const deleteAccount = (token, password) => call("deleteAccount", { password }, token);

/**
 * Sends `changes` (see shared/syncMerge.js) made since version `rev`.
 * @returns {Promise<{rev: number, deck?: object}>} the new version, with the
 *   whole deck if other devices changed something in the meantime
 */
export async function sync(token, { rev, changes }) {
  if (changes && new Blob([JSON.stringify(changes)]).size > MAX_BYTES) throw new CloudError("too_large");
  return call("sync", { rev, changes }, token);
}

/** @returns {Promise<Array<{id, savedAt, words, device, deviceId}>>} newest first */
export const listBackups = async (token) => (await call("listBackups", {}, token)).backups;

/** Writes over backup `id`, or makes a new one. @returns {Promise<{id, savedAt}>} */
export async function saveBackup(token, { id, data, deviceId }) {
  if (new Blob([JSON.stringify(data)]).size > MAX_BYTES) throw new CloudError("too_large");
  return call("saveBackup", { id, data, deviceId, device: deviceName() }, token);
}

/** @returns {Promise<{cards, tags, formatProfiles}>} */
export const readBackup = async (token, id) => parseBackup((await call("readBackup", { id }, token)).data);

/** Checks a backup before it replaces anything on this device. */
export function parseBackup(raw) {
  const cards = (Array.isArray(raw?.cards) ? raw.cards : []).filter((card) => card?.id && card.word).map(migrateCard);
  if (cards.length === 0) throw new CloudError("invalid");
  return {
    cards,
    tags: Array.isArray(raw.tags) && raw.tags.length > 0 ? raw.tags : BUILT_IN_TAGS,
    formatProfiles: Array.isArray(raw.formatProfiles) ? raw.formatProfiles : [],
  };
}

/** Tells a learner's devices apart in the backup list, e.g. "SM-A515F". */
function deviceName() {
  const model = /Android [^;]+; ([^;)]+?)(?: Build\/[^;)]*)?[;)]/.exec(navigator.userAgent)?.[1];
  return (model || (/Android/.test(navigator.userAgent) ? "Android phone" : "Web browser")).slice(0, 40);
}
