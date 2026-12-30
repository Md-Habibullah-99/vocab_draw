/**
 * Backup server for Vocabulary Drawer.
 * -------------------------------------
 * Sits between the app and MongoDB, so the database password never leaves
 * this server. Every learner has an account (email + password) and can only
 * reach their own backups.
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

const DAY = 24 * 60 * 60 * 1000;
const SESSION_DAYS = 365;
const KEEP_PER_DEVICE = 7;
const KEEP_PER_USER = 28;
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

function readNewPassword(body) {
  const password = readText(body, "password", 200);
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

async function startSession(db, userId) {
  const token = randomBytes(32).toString("base64url");
  await db
    .collection("sessions")
    .insertOne({ _id: sha256(token), userId, expiresAt: new Date(Date.now() + SESSION_DAYS * DAY) });
  return token;
}

async function requireUser(db, req) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization || "")?.[1];
  const session = token && (await db.collection("sessions").findOne({ _id: sha256(token), expiresAt: { $gt: new Date() } }));
  if (!session) throw new ApiError("signin", 401);
  return { userId: session.userId, sessionId: session._id };
}

function backupId(body) {
  const id = readText(body, "id", 24);
  if (!/^[0-9a-f]{24}$/.test(id)) throw new ApiError("missing", 404);
  return new ObjectId(id);
}

// ---- Actions ------------------------------------------------------------

const ACTIONS = {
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
    try {
      await db.collection("users").insertOne(user);
    } catch (err) {
      if (err.code === 11000) throw new ApiError("email_taken", 409);
      throw err;
    }
    return { email, token: await startSession(db, user._id), recoveryCode };
  },

  async signIn({ db, body, ip }) {
    const email = readEmail(body);
    const password = readText(body, "password", 200);
    await limit(db, `signin-ip:${ip}`, 60);
    await limit(db, `signin:${email}`, 10);
    const user = await db.collection("users").findOne({ email });
    if (!(await secretMatches(password, user?.password))) throw new ApiError("wrong_password", 403);
    return { email, token: await startSession(db, user._id) };
  },

  /** Forgotten password. Signs out every device and issues a new code. */
  async resetPassword({ db, body, ip }) {
    const email = readEmail(body);
    const code = plainCode(readText(body, "recoveryCode", 40));
    const password = readNewPassword(body);
    await limit(db, `reset-ip:${ip}`, 30);
    await limit(db, `reset:${email}`, 10);
    const user = await db.collection("users").findOne({ email });
    if (!(await secretMatches(code, user?.recovery))) throw new ApiError("wrong_code", 403);
    const recoveryCode = newRecoveryCode();
    await db.collection("users").updateOne(
      { _id: user._id },
      { $set: { password: await hashSecret(password), recovery: await hashSecret(plainCode(recoveryCode)) } },
    );
    await db.collection("sessions").deleteMany({ userId: user._id });
    return { email, token: await startSession(db, user._id), recoveryCode };
  },

  async signOut({ db, req }) {
    const { sessionId } = await requireUser(db, req);
    await db.collection("sessions").deleteOne({ _id: sessionId });
    return {};
  },

  async deleteAccount({ db, req, body }) {
    const { userId } = await requireUser(db, req);
    await limit(db, `delete:${userId}`, 10);
    const user = await db.collection("users").findOne({ _id: userId });
    if (!(await secretMatches(readText(body, "password", 200), user?.password))) throw new ApiError("wrong_password", 403);
    await db.collection("backups").deleteMany({ userId });
    await db.collection("sessions").deleteMany({ userId });
    await db.collection("users").deleteOne({ _id: userId });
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
      data: await gzipAsync(JSON.stringify(data)),
    };
    const collection = db.collection("backups");

    if (body.id) {
      const _id = backupId(body);
      const { matchedCount } = await collection.updateOne({ _id, userId }, { $set: backup });
      if (matchedCount === 0) throw new ApiError("missing", 404);
      return { id: body.id, savedAt: backup.savedAt };
    }

    const { insertedId } = await collection.insertOne({ userId, ...backup });
    // Keep the newest few of each device, and a total per account.
    const all = await collection.find({ userId }, { projection: { deviceId: 1 } }).sort({ savedAt: -1 }).toArray();
    const seen = {};
    const old = all.filter((b, index) => {
      seen[b.deviceId] = (seen[b.deviceId] || 0) + 1;
      return !b._id.equals(insertedId) && (seen[b.deviceId] > KEEP_PER_DEVICE || index >= KEEP_PER_USER);
    });
    if (old.length > 0) await collection.deleteMany({ userId, _id: { $in: old.map((b) => b._id) } });
    return { id: insertedId.toHexString(), savedAt: backup.savedAt };
  },

  async readBackup({ db, req, body }) {
    const { userId } = await requireUser(db, req);
    const backup = await db.collection("backups").findOne({ _id: backupId(body), userId });
    if (!backup) throw new ApiError("missing", 404);
    return { data: JSON.parse(await gunzipAsync(backup.data.buffer)) };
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
