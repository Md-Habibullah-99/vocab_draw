/**
 * driveBackup.js
 * ---------------
 * Reads and writes backup files in the app's private Google Drive folder
 * ("appDataFolder"). Learners don't see that folder among their files,
 * so it can't be tidied away by accident.
 *
 * Each file is one JSON snapshot. hooks/useDriveBackup.js decides when to
 * write a new one and when to update the latest.
 */
import { DriveError, forgetToken, getToken } from "./driveAuth.js";
import { DEFAULT_SETTINGS, migrateCard, randomId } from "./storage.js";
import { BUILT_IN_TAGS } from "./categoryTree.js";

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD_API = "https://www.googleapis.com/upload/drive/v3";
const APP = "vocabulary-drawer";
const FORMAT = 1;
const FILE_FIELDS = "id,modifiedTime,properties";

async function toDriveError(response) {
  const reason = await response
    .json()
    .then((body) => body.error?.errors?.[0]?.reason || body.error?.status)
    .catch(() => "");
  if (response.status === 401) return new DriveError("signin");
  if (response.status === 404) return new DriveError("missing");
  if (reason === "storageQuotaExceeded") return new DriveError("quota");
  if (reason === "insufficientPermissions") return new DriveError("denied");
  // The Drive API isn't switched on in the Google Cloud project.
  if (reason === "accessNotConfigured") return new DriveError("setup");
  return new DriveError("other", new Error(`Drive answered ${response.status} ${reason}`));
}

/** `auth` is getToken's options, or { knownToken } right after signing in. */
async function request(auth, url, options = {}) {
  const send = async (token) => {
    try {
      return await fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${token}` } });
    } catch (err) {
      throw new DriveError("network", err);
    }
  };
  const token = auth.knownToken || (await getToken(auth));
  let response = await send(token);
  if (response.status === 401 && !auth.knownToken) {
    // An expired token can still be in the phone's cache.
    await forgetToken(token);
    response = await send(await getToken(auth));
  }
  if (!response.ok) throw await toDriveError(response);
  return response;
}

/** Email of the signed-in account. */
export async function fetchEmail(auth) {
  const response = await request(auth, `${API}/about?fields=user(emailAddress)`);
  return (await response.json()).user.emailAddress;
}

/** @returns {Promise<Array<{id, savedAt, words, device, deviceId}>>} newest first */
export async function listBackups(auth) {
  const params = new URLSearchParams({
    spaces: "appDataFolder",
    orderBy: "modifiedTime desc",
    pageSize: "100",
    fields: `files(${FILE_FIELDS})`,
  });
  const { files = [] } = await (await request(auth, `${API}/files?${params}`)).json();
  return files
    .filter((file) => file.properties?.app === APP)
    .map((file) => ({
      id: file.id,
      savedAt: file.modifiedTime,
      words: Number(file.properties.words) || 0,
      device: file.properties.device || "",
      deviceId: file.properties.deviceId,
    }));
}

/**
 * Writes `data` over `fileId`, or to a new file without one.
 * @returns {Promise<{id: string, savedAt: string}>}
 */
export async function writeBackup(auth, { fileId, data, device, deviceId }) {
  const savedAt = new Date().toISOString();
  const metadata = {
    name: `${APP}-${savedAt.slice(0, 10)}.json`,
    mimeType: "application/json",
    // Drive allows 124 bytes per property.
    properties: { app: APP, words: String(data.cards.length), device: device.slice(0, 30), deviceId },
    ...(fileId ? {} : { parents: ["appDataFolder"] }),
  };
  const boundary = `backup-${randomId()}`;
  const part = (body) => `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(body)}\r\n`;

  const response = await request(
    auth,
    `${UPLOAD_API}/files${fileId ? `/${fileId}` : ""}?uploadType=multipart&fields=id,modifiedTime`,
    {
      method: fileId ? "PATCH" : "POST",
      headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
      body: `${part(metadata)}${part({ app: APP, format: FORMAT, savedAt, ...data })}--${boundary}--`,
    },
  );
  const file = await response.json();
  return { id: file.id, savedAt: file.modifiedTime };
}

export async function deleteBackup(auth, fileId) {
  await request(auth, `${API}/files/${fileId}`, { method: "DELETE" });
}

/** @returns {Promise<{cards, tags, formatProfiles, settings}>} */
export async function readBackup(auth, fileId) {
  const response = await request(auth, `${API}/files/${fileId}?alt=media`);
  return parseBackup(await response.json().catch(() => null));
}

/** Checks a snapshot before it replaces anything on this device. */
export function parseBackup(raw) {
  // A newer app version may store things this one would lose.
  if (raw?.app !== APP || !(raw.format <= FORMAT) || !Array.isArray(raw.cards)) throw new DriveError("invalid");
  const cards = raw.cards.filter((card) => card?.id && card.word).map(migrateCard);
  if (cards.length === 0) throw new DriveError("invalid");
  return {
    cards,
    tags: Array.isArray(raw.tags) && raw.tags.length > 0 ? raw.tags : BUILT_IN_TAGS,
    formatProfiles: Array.isArray(raw.formatProfiles) ? raw.formatProfiles : [],
    settings: { ...DEFAULT_SETTINGS, ...raw.settings },
  };
}
