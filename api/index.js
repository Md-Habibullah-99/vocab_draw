/**
 * Backend of Vocabulary Drawer: accounts, sync and earlier copies.
 * -----------------------------------------------------------------
 * Sits between the app and MongoDB, so the database password never leaves
 * this server. Every learner has an account (email + password) and can only
 * reach their own words.
 *
 * Collections: users, sessions, limits; decks (one per account, the words as
 * they are now, with a version number); backups (copies from earlier days).
 *
 *   GET  /api   → is the server connected to the database?
 *   POST /api   → { action, ... }, see ACTIONS. Answers { error: code } on
 *                 failure; src/utils/cloudApi.js turns codes into messages.
 *
 * Passwords and recovery codes are stored as scrypt hashes and sessions as
 * SHA-256 hashes: nothing in the database can be used to sign in.
 */
import { createHash, randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import { MongoClient, ObjectId } from "mongodb";
import { packCard, parseWordList, unpackCard } from "../shared/readyWords.js";
import { applyChanges, EMPTY_DECK, LISTS } from "../shared/syncMerge.js";
import wordList from "../shared/wordList.js";

const DAY = 24 * 60 * 60 * 1000;
const SESSION_DAYS = 365;
const KEEP_PER_DEVICE = 7;
const KEEP_PER_USER = 28;
const COPIES = "daily"; // deviceId of the copies this server makes itself
const DELETE_AFTER_DAYS = 30; // until then, signing in brings a deleted account back
const MAX_BODY = 4 * 1024 * 1024; // Vercel refuses anything over 4.5 MB
const LIMIT_WINDOW = 15 * 60 * 1000;

const scryptAsync = promisify(scrypt);
const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

class ApiError extends Error {
  constructor(code, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

// ---- Database -----------------------------------------------------------

let connection = null; // reused while the server stays warm

function database() {
  if (!process.env.MONGODB_URI) throw new ApiError("no_database_url", 500);
  connection ??= connect().catch((err) => {
    connection = null; // try again on the next request
    throw err;
  });
  return connection;
}

async function connect() {
  const client = new MongoClient(process.env.MONGODB_URI, { maxPoolSize: 5, serverSelectionTimeoutMS: 8000 });
  try {
    await client.connect();
    const db = client.db("vocabulary_drawer");
    await Promise.all([
      db.collection("users").createIndex({ email: 1 }, { unique: true }),
      db.collection("sessions").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      db.collection("sessions").createIndex({ userId: 1 }),
      db.collection("limits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
      db.collection("backups").createIndex({ userId: 1, savedAt: -1 }),
      // Only deleted accounts have a purgeAt: MongoDB then removes them by itself.
      ...["users", "decks", "backups"].map((name) =>
        db.collection(name).createIndex({ purgeAt: 1 }, { expireAfterSeconds: 0 }),
      ),
    ]);
    return db;
  } catch (err) {
    await client.close().catch(() => {});
    throw err;
  }
}

// ---- Accounts -----------------------------------------------------------

const sha256 = (text) => createHash("sha256").update(text).digest("hex");

async function hashSecret(secret, salt = randomBytes(16)) {
  const key = await scryptAsync(secret.normalize("NFKC"), salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

async function secretMatches(secret, stored) {
  // Without an account, do the same work so timing doesn't reveal that.
  const hash = await hashSecret(secret, stored ? Buffer.from(stored.split(":")[0], "hex") : undefined);
  return !!stored && timingSafeEqual(Buffer.from(hash), Buffer.from(stored));
}

/** Like "K7QM-X2RD-9HTW-4PNB"; no letters that look like digits. */
function newRecoveryCode() {
  const letters = "ABCDEFGHJKMNPQRTUVWXY2346789";
  const pick = () => Array.from({ length: 4 }, () => letters[randomInt(letters.length)]).join("");
  return [pick(), pick(), pick(), pick()].join("-");
}

const plainCode = (code) => code.toUpperCase().replace(/[^A-Z0-9]/g, "");

function readText(body, key, max) {
  const value = body[key];
  if (typeof value !== "string" || value.length === 0 || value.length > max) throw new ApiError("bad_request");
  return value;
}

function readEmail(body) {
  const email = readText(body, "email", 254).trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError("bad_email");
  return email;
}

function readNewPassword(body, key = "password") {
  const password = readText(body, key, 200);
  if (password.length < 8) throw new ApiError("weak_password");
  return password;
}

/** Counts attempts, and refuses once there were too many in 15 minutes. */
async function limit(db, name, max) {
  const window = Math.floor(Date.now() / LIMIT_WINDOW);
  const entry = await db.collection("limits").findOneAndUpdate(
    { _id: sha256(`${name}:${window}`) },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(Date.now() + LIMIT_WINDOW) } },
    { upsert: true, returnDocument: "after" },
  );
  if (entry.count > max) throw new ApiError("too_many_attempts", 429);
}

const readDevice = (body) => (typeof body.device === "string" && body.device ? body.device.slice(0, 60) : undefined);

async function startSession(db, userId, body) {
  const token = randomBytes(32).toString("base64url");
  await db
    .collection("sessions")
    .insertOne({
      _id: sha256(token),
      userId,
      device: readDevice(body),
      seenAt: new Date(),
      expiresAt: new Date(Date.now() + SESSION_DAYS * DAY),
    });
  return token;
}

/** For the list of devices. At most one write a day for each of them. */
async function noteSeen(db, { sessionId, device, seenAt }, body) {
  const current = readDevice(body);
  if (Date.now() - (seenAt?.getTime() || 0) < DAY && (device || !current)) return;
  const seen = { seenAt: new Date(), ...(current && { device: current }) };
  await db.collection("sessions").updateOne({ _id: sessionId }, { $set: seen });
}

/** The account as it's found by signing in; too late once it's being removed. */
async function findUser(db, email) {
  const user = await db.collection("users").findOne({ email });
  return user?.purgeAt <= new Date() ? null : user;
}

/** Signing in to a deleted account brings it back. */
async function keepAccount(db, user) {
  if (!user.purgeAt) return;
  const keep = { $unset: { purgeAt: "" } };
  await db.collection("decks").updateOne({ _id: user._id }, keep);
  await db.collection("backups").updateMany({ userId: user._id }, keep);
  await db.collection("users").updateOne({ _id: user._id }, keep);
}

/**
 * Signing up again after deleting the account, without its words. Until the
 * day they would have been removed anyway, they stay among the earlier copies.
 */
async function startFresh(db, { _id: userId, purgeAt }, changes) {
  const decks = db.collection("decks");
  const saved = await decks.findOne({ _id: userId });
  const words = saved ? (await unpack(saved.data)).cards.length : 0;
  if (words > 0) {
    await addCopy(db, userId, {
      savedAt: saved.updatedAt,
      words,
      device: "Deleted account",
      deviceId: "deleted",
      data: saved.data.buffer,
      purgeAt,
    });
  }
  const today = new Date().toISOString().slice(0, 10);
  const empty = { rev: (saved?.rev || 0) + 1, data: await pack(EMPTY_DECK), copiedOn: today, updatedAt: new Date() };
  await decks.updateOne({ _id: userId }, { $set: empty, $unset: { purgeAt: "" } }, { upsert: true });
  await db.collection("users").updateOne({ _id: userId }, { $set: changes, $unset: { purgeAt: "", name: "" } });
}

async function requireUser(db, req) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1];
  const session = token && (await db.collection("sessions").findOne({ _id: sha256(token), expiresAt: { $gt: new Date() } }));
  if (!session) throw new ApiError("signin", 401);
  const { _id: sessionId, userId, email, name, device, seenAt } = session;
  return { sessionId, userId, email, name, device, seenAt };
}

/** For changes to the account itself: being signed in isn't enough. */
async function requirePassword(db, req, body) {
  const session = await requireUser(db, req);
  const password = readText(body, "password", 200);
  await limit(db, `password:${session.userId}`, 10);
  const user = await db.collection("users").findOne({ _id: session.userId });
  if (!(await secretMatches(password, user?.password))) throw new ApiError("wrong_password", 403);
  return session;
}

function backupId(body) {
  const id = readText(body, "id", 24);
  if (!/^[0-9a-f]{24}$/.test(id)) throw new ApiError("missing", 404);
  return new ObjectId(id);
}

// Ready-made words are stored without their texts: see shared/readyWords.js.
const readyWords = parseWordList(wordList);

const pack = (deck) => gzipAsync(JSON.stringify({ ...deck, cards: deck.cards.map((card) => packCard(readyWords, card)) }));

async function unpack(data) {
  const deck = JSON.parse(await gunzipAsync(data.buffer));
  return { ...deck, cards: deck.cards.map((card) => unpackCard(readyWords, card)) };
}

/** Stores an earlier copy, and drops the oldest beyond the limits. */
async function addCopy(db, userId, copy) {
  const collection = db.collection("backups");
  const { insertedId } = await collection.insertOne({ userId, ...copy });
  const all = await collection.find({ userId }, { projection: { deviceId: 1 } }).sort({ savedAt: -1 }).toArray();
  const seen = {};
  const old = all.filter((b, index) => {
    seen[b.deviceId] = (seen[b.deviceId] || 0) + 1;
    return !b._id.equals(insertedId) && (seen[b.deviceId] > KEEP_PER_DEVICE || index >= KEEP_PER_USER);
  });
  if (old.length > 0) await collection.deleteMany({ userId, _id: { $in: old.map((b) => b._id) } });
  return insertedId.toHexString();
}

/** Accounts from before sync (app 2.2) start with their newest backup. */
async function firstDeck(db, userId) {
  const [backup] = await db.collection("backups").find({ userId }).sort({ savedAt: -1 }).limit(1).toArray();
  if (!backup) return EMPTY_DECK;
  const { cards, tags = [], formatProfiles = [] } = await unpack(backup.data);
  return { cards, tags, formatProfiles };
}

function isValidChanges(changes) {
  const isItem = (item) => typeof item?.id === "string" && item.id.length > 0 && item.id.length < 200;
  return (
    typeof changes === "object" &&
    Object.entries(changes).every(
      ([list, change]) =>
        LISTS.includes(list) &&
        [change?.add, change?.edit, change?.remove].every(Array.isArray) &&
        change.add.every((entry) => Array.isArray(entry) && isItem(entry[0])) &&
        change.edit.every(isItem),
    )
  );
}

// ---- Actions ------------------------------------------------------------

const ACTIONS = {
  /**
   * The email of a deleted account is kept until it's removed for good. Its
   * owner is asked what to do (deleted_account): sign in to bring it back, or
   * sign up again with `fresh`. App 2.7 doesn't send `fresh`.
   */
  async signUp({ db, body, ip }) {
    const email = readEmail(body);
    const password = readNewPassword(body);
    await limit(db, `signup:${ip}`, 10);
    const recoveryCode = newRecoveryCode();
    const user = {
      email,
      password: await hashSecret(password),
      recovery: await hashSecret(plainCode(recoveryCode)),
      createdAt: new Date(),
    };
    // Past its date, but MongoDB hasn't come round to removing it yet.
    await db.collection("users").deleteOne({ email, purgeAt: { $lte: new Date() } });
    try {
      await db.collection("users").insertOne(user);
    } catch (err) {
      if (err.code !== 11000) throw err;
      const deleted = await db.collection("users").findOne({ email, purgeAt: { $exists: true } });
      if (!deleted || typeof body.fresh !== "boolean") throw new ApiError("email_taken", 409);
      await limit(db, `signin:${email}`, 10);
      if (!(await secretMatches(password, deleted.password))) throw new ApiError("email_taken", 409);
      if (!body.fresh) throw new ApiError("deleted_account", 409);
      const { recovery, createdAt } = user;
      await startFresh(db, deleted, { recovery, createdAt });
      user._id = deleted._id;
    }
    return { email, token: await startSession(db, user._id, body), recoveryCode };
  },

  async signIn({ db, body, ip }) {
    const email = readEmail(body);
    const password = readText(body, "password", 200);
    await limit(db, `signin-ip:${ip}`, 60);
    await limit(db, `signin:${email}`, 10);
    const user = await findUser(db, email);
    if (!(await secretMatches(password, user?.password))) throw new ApiError("wrong_password", 403);
    await keepAccount(db, user);
    return { email, name: user.name, token: await startSession(db, user._id, body), restored: !!user.purgeAt };
  },

  /** Forgotten password. Signs out every device and issues a new code. */
  async resetPassword({ db, body, ip }) {
    const email = readEmail(body);
    const code = plainCode(readText(body, "recoveryCode", 40));
    const password = readNewPassword(body);
    await limit(db, `reset-ip:${ip}`, 30);
    await limit(db, `reset:${email}`, 10);
    const user = await findUser(db, email);
    if (!(await secretMatches(code, user?.recovery))) throw new ApiError("wrong_code", 403);
    const recoveryCode = newRecoveryCode();
    await db.collection("users").updateOne(
      { _id: user._id },
      { $set: { password: await hashSecret(password), recovery: await hashSecret(plainCode(recoveryCode)) } },
    );
    await db.collection("sessions").deleteMany({ userId: user._id });
    await keepAccount(db, user);
    return { email, name: user.name, token: await startSession(db, user._id, body), recoveryCode };
  },

  async signOut({ db, req }) {
    const { sessionId } = await requireUser(db, req);
    await db.collection("sessions").deleteOne({ _id: sessionId });
    return {};
  },

  async accountInfo({ db, req }) {
    const { userId, sessionId } = await requireUser(db, req);
    const user = await db.collection("users").findOne({ _id: userId });
    if (!user) throw new ApiError("signin", 401);
    const sessions = await db
      .collection("sessions")
      .find({ userId, expiresAt: { $gt: new Date() } })
      .sort({ seenAt: -1 })
      .toArray();
    return {
      createdAt: user.createdAt,
      // The ids are hashes of the tokens, so they can't be used to sign in.
      devices: sessions.map(({ _id, device, seenAt }) => ({ id: _id, device, seenAt, isThis: _id === sessionId })),
    };
  },

  /** Signs out device `id`, or without it all devices but this one. */
  async signOutDevices({ db, req, body }) {
    const { userId, sessionId } = await requireUser(db, req);
    const which = body.id === undefined ? { $ne: sessionId } : readText(body, "id", 64);
    await db.collection("sessions").deleteMany({ userId, _id: which });
    return {};
  },

  /** An empty name removes it. */
  async changeName({ db, req, body }) {
    const { userId } = await requireUser(db, req);
    if (typeof body.name !== "string" || body.name.length > 60) throw new ApiError("bad_request");
    const name = body.name.trim();
    await db.collection("users").updateOne({ _id: userId }, { $set: { name } });
    await db.collection("sessions").updateMany({ userId }, { $set: { name } }); // see changeEmail
    return { name };
  },

  /** Signs out the other devices, in case someone else knew the old password. */
  async changePassword({ db, req, body }) {
    const newPassword = readNewPassword(body, "newPassword");
    const { userId, sessionId } = await requirePassword(db, req, body);
    await db.collection("users").updateOne({ _id: userId }, { $set: { password: await hashSecret(newPassword) } });
    await db.collection("sessions").deleteMany({ userId, _id: { $ne: sessionId } });
    return {};
  },

  async changeEmail({ db, req, body }) {
    const email = readEmail(body);
    const { userId } = await requirePassword(db, req, body);
    try {
      await db.collection("users").updateOne({ _id: userId }, { $set: { email } });
    } catch (err) {
      if (err.code === 11000) throw new ApiError("email_taken", 409);
      throw err;
    }
    // `sync` passes it on from here, so the other devices show it too.
    await db.collection("sessions").updateMany({ userId }, { $set: { email } });
    return { email };
  },

  /** The old code stops working. */
  async newRecoveryCode({ db, req, body }) {
    const { userId } = await requirePassword(db, req, body);
    const recoveryCode = newRecoveryCode();
    const recovery = await hashSecret(plainCode(recoveryCode));
    await db.collection("users").updateOne({ _id: userId }, { $set: { recovery } });
    return { recoveryCode };
  },

  /** Signs out everywhere now, and removes everything after DELETE_AFTER_DAYS. */
  async deleteAccount({ db, req, body }) {
    const { userId } = await requirePassword(db, req, body);
    const purge = { $set: { purgeAt: new Date(Date.now() + DELETE_AFTER_DAYS * DAY) } };
    await db.collection("users").updateOne({ _id: userId }, purge);
    await db.collection("sessions").deleteMany({ userId });
    await db.collection("decks").updateOne({ _id: userId }, purge);
    await db.collection("backups").updateMany({ userId }, purge);
    return {};
  },

  async listBackups({ db, req }) {
    const { userId } = await requireUser(db, req);
    const backups = await db
      .collection("backups")
      .find({ userId }, { projection: { data: 0, userId: 0 } })
      .sort({ savedAt: -1 })
      .toArray();
    return { backups: backups.map(({ _id, ...backup }) => ({ id: _id.toHexString(), ...backup })) };
  },

  /**
   * Applies `changes` made on version `rev` and answers with the new
   * version. If other devices got there first, the whole deck comes along.
   * Asking without changes only costs two small reads. `email` and
   * `name` are only there if they were changed since this device signed in.
   */
  async sync({ db, req, body }) {
    const session = await requireUser(db, req);
    const { userId, email, name } = session;
    await noteSeen(db, session, body);
    const { rev, changes } = body;
    if (!Number.isInteger(rev)) throw new ApiError("bad_request");
    const decks = db.collection("decks");

    if (!changes) {
      const current = await decks.findOne({ _id: userId }, { projection: { rev: 1 } });
      if (current?.rev === rev) return { rev, email, name };
    } else if (!isValidChanges(changes)) {
      throw new ApiError("bad_request");
    }

    // Two devices can write at once: only save over the version we read.
    for (let attempt = 0; attempt < 6; attempt += 1) {
      const today = new Date().toISOString().slice(0, 10);
      let saved = await decks.findOne({ _id: userId });
      if (!saved) {
        const data = await pack(await firstDeck(db, userId));
        const first = { rev: 1, data, copiedOn: today, updatedAt: new Date() };
        await decks.updateOne({ _id: userId }, { $setOnInsert: first }, { upsert: true });
        saved = await decks.findOne({ _id: userId });
      }
      const current = await unpack(saved.data);
      const currentRev = saved.rev;
      if (!changes) return { rev: currentRev, deck: current, email, name };

      const next = applyChanges(current, changes);
      if (Buffer.byteLength(JSON.stringify(next)) > MAX_BODY) throw new ApiError("too_large", 413);
      const deck = { rev: currentRev + 1, data: await pack(next), copiedOn: today, updatedAt: new Date() };
      const { matchedCount } = await decks.updateOne({ _id: userId, rev: currentRev }, { $set: deck });
      if (matchedCount === 0) continue;
      // Before the first change of a day, keep a copy of how it was.
      if (saved.copiedOn !== today && current.cards.length > 0) {
        await addCopy(db, userId, {
          savedAt: saved.updatedAt,
          words: current.cards.length,
          device: "Daily copy",
          deviceId: COPIES,
          data: saved.data.buffer,
        });
      }
      return { rev: deck.rev, deck: currentRev === rev ? undefined : next, email, name };
    }
    throw new ApiError("busy", 503);
  },

  /** Updates backup `id`, or makes a new one without it. */
  async saveBackup({ db, req, body }) {
    const { userId } = await requireUser(db, req);
    const { data } = body;
    if (!Array.isArray(data?.cards) || data.cards.length === 0) throw new ApiError("empty");
    const deviceId = readText(body, "deviceId", 60);
    const backup = {
      savedAt: new Date(),
      words: data.cards.length,
      device: readText(body, "device", 60),
      deviceId,
      data: await pack(data),
    };
    const collection = db.collection("backups");

    if (body.id) {
      const _id = backupId(body);
      const { matchedCount } = await collection.updateOne({ _id, userId }, { $set: backup });
      if (matchedCount === 0) throw new ApiError("missing", 404);
      return { id: body.id, savedAt: backup.savedAt };
    }

    return { id: await addCopy(db, userId, backup), savedAt: backup.savedAt };
  },

  async readBackup({ db, req, body }) {
    const { userId } = await requireUser(db, req);
    const backup = await db.collection("backups").findOne({ _id: backupId(body), userId });
    if (!backup) throw new ApiError("missing", 404);
    return { data: await unpack(backup.data) };
  },
};

// ---- HTTP ---------------------------------------------------------------

async function readBody(req) {
  let body = req.body; // Vercel has already parsed it
  if (body === undefined) {
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) throw new ApiError("too_large", 413);
      chunks.push(chunk);
    }
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw new ApiError("bad_request");
    }
  }
  if (!body || typeof body !== "object") throw new ApiError("bad_request");
  return body;
}

/** For whoever is setting the server up: what to fix, without any secrets. */
async function status() {
  try {
    await (await database()).command({ ping: 1 });
    return [200, { ok: true, message: "The server is working and connected to MongoDB." }];
  } catch (err) {
    console.error(err);
    let message = "Can't reach MongoDB. In Atlas → Network Access, allow access from anywhere (0.0.0.0/0).";
    if (err.code === "no_database_url") message = "The MONGODB_URI environment variable is missing. Add it and redeploy.";
    else if (err.code === 18 || err.code === 8000) message = "MongoDB refused the username or password in MONGODB_URI.";
    else if (err.name === "MongoParseError" || err.name === "MongoInvalidArgumentError" || err.code === "ERR_INVALID_URL")
      message = "MONGODB_URI isn't a valid connection string. Copy it from Atlas again.";
    else if (err.code === "ENOTFOUND" || err.syscall === "querySrv") message = "The cluster address in MONGODB_URI doesn't exist.";
    return [500, { ok: false, message }];
  }
}

export default async function handler(req, res) {
  const send = (code, body) => {
    res.statusCode = code;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify(body));
  };
  // Any origin may call: access depends on the session token, not cookies.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
  res.setHeader("Access-Control-Max-Age", "86400");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return send(200, {});
  if (req.method === "GET") return send(...(await status()));
  if (req.method !== "POST") return send(405, { error: "bad_request" });

  try {
    const body = await readBody(req);
    if (!Object.hasOwn(ACTIONS, body.action)) throw new ApiError("bad_request");
    const ip = (req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "").split(",")[0].trim();
    return send(200, await ACTIONS[body.action]({ db: await database(), req, body, ip }));
  } catch (err) {
    if (!(err instanceof ApiError)) console.error(err);
    return send(err.status || 500, { error: err instanceof ApiError ? err.code : "server" });
  }
}
