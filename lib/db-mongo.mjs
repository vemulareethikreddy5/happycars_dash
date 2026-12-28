import { MongoClient } from "mongodb";
import { randomBytes, scryptSync, timingSafeEqual, createHash } from "node:crypto";
import { initialState } from "./seed.mjs";
import { KINDS } from "./fleet.mjs";
import { apply, FleetError } from "./commands.mjs";
import { canonical, digest } from "./fingerprint.mjs";

const clients = new Map();

function hashPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (!stored || typeof stored !== "string") return false;
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hexHash] = parts;
  try {
    const derived = scryptSync(password, salt, 64);
    const expected = Buffer.from(hexHash, "hex");
    if (derived.length !== expected.length) return false;
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

function getClient(uri) {
  let entry = clients.get(uri);
  if (!entry) {
    const client = new MongoClient(uri, {
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 10000,
    });
    entry = {
      client,
      ready: client.connect().catch((err) => {
        clients.delete(uri);
        throw err;
      }),
    };
    clients.set(uri, entry);
  }
  return entry;
}

export function createMongoHandle(uri, dbName = "happycars") {
  if (!uri) {
    throw new FleetError("MONGODB_URI is not configured.", 503);
  }
  const handle = {
    isMongo: true,
    direct: true,
    uri,
    dbName,
    async getDb() {
      const entry = getClient(uri);
      await entry.ready;
      return entry.client.db(dbName);
    },
    async getClientAndDb() {
      const entry = getClient(uri);
      await entry.ready;
      return { client: entry.client, db: entry.client.db(dbName) };
    },
    async rpc(fn, args = []) {
      const target = DIRECT_FNS[fn];
      if (!target) {
        throw new Error(`Unknown MongoDB RPC method: ${fn}`);
      }
      return target(handle, ...args);
    },
  };
  return handle;
}

function rowsOf(state) {
  return KINDS.flatMap((kind) =>
    state[kind].map((r) => ({ kind, id: r.id, data: r, json: JSON.stringify(r) })),
  );
}

// --- Workspace state (lib/storage.mjs) ---

export async function mongoReadState(handle, space) {
  if (space !== "live") throw new FleetError("Unknown workspace.");
  const db = await handle.getDb();
  const spacesCol = db.collection("fleet_spaces");
  const recordsCol = db.collection("fleet_records");

  let spaceDoc = await spacesCol.findOne({ _id: space });
  if (!spaceDoc) {
    const rows = rowsOf(initialState(space));
    await recordsCol.bulkWrite(
      rows.map((r, i) => ({
        updateOne: {
          filter: { _id: `${space}/${r.kind}/${r.id}` },
          update: {
            $setOnInsert: {
              _id: `${space}/${r.kind}/${r.id}`,
              space,
              kind: r.kind,
              id: r.id,
              data: r.data,
              seq: i + 1,
            },
          },
          upsert: true,
        },
      })),
    );
    await spacesCol.updateOne(
      { _id: space },
      { $setOnInsert: { _id: space, id: space, revision: 1 } },
      { upsert: true },
    );
    spaceDoc = await spacesCol.findOne({ _id: space });
  }

  const docs = await recordsCol
    .find({ space })
    .sort({ seq: 1, _id: 1 })
    .toArray();
  const state = Object.fromEntries(KINDS.map((k) => [k, []]));
  for (const doc of docs) {
    if (!state[doc.kind]) continue;
    state[doc.kind].push(
      typeof doc.data === "string" ? JSON.parse(doc.data) : doc.data,
    );
  }
  return { state, revision: spaceDoc.revision, space };
}

export async function mongoCommitCommand(
  handle,
  space,
  op,
  payload,
  user,
  commandKey,
) {
  const fingerprint = await digest(JSON.stringify(canonical([op, payload])));
  const { client, db } = await handle.getClientAndDb();
  const spacesCol = db.collection("fleet_spaces");
  const recordsCol = db.collection("fleet_records");
  const commandsCol = db.collection("fleet_commands");

  const readDuplicate = () =>
    commandsCol.findOne({ _id: `${space}/${commandKey}` });

  async function replay(row) {
    const parsed =
      typeof row.result === "string" ? JSON.parse(row.result) : row.result;
    const { fingerprint: original, ...result } = parsed;
    if (result.discarded)
      throw new FleetError(
        "This pending request was discarded. Start a new change.",
        409,
      );
    if (result.operation !== op || (original && original !== fingerprint))
      throw new FleetError("This reference belongs to a different change.", 409);
    return { ...(await mongoReadState(handle, space)), result };
  }

  for (let attempt = 0; attempt < 4; attempt++) {
    const snap = await mongoReadState(handle, space);
    const duplicate = await readDuplicate();
    if (duplicate) return replay(duplicate);

    const before = new Map(
      rowsOf(snap.state).map((row) => [`${row.kind}/${row.id}`, row.json]),
    );
    const result = {
      ...apply(snap.state, op, payload, user, space),
      operation: op,
      by: user.name,
    };
    const changes = rowsOf(snap.state).filter(
      (row) => before.get(`${row.kind}/${row.id}`) !== row.json,
    );

    const session = client.startSession();
    let newRevision = null;
    try {
      await session.withTransaction(async () => {
        const updated = await spacesCol.findOneAndUpdate(
          { _id: space, revision: snap.revision },
          { $inc: { revision: 1 } },
          { session, returnDocument: "after" },
        );
        if (!updated) {
          return;
        }
        if (changes.length) {
          const seqBase = Date.now();
          await recordsCol.bulkWrite(
            changes.map((row, i) => ({
              updateOne: {
                filter: { _id: `${space}/${row.kind}/${row.id}` },
                update: {
                  $set: { space, kind: row.kind, id: row.id, data: row.data },
                  $setOnInsert: { seq: seqBase + i },
                },
                upsert: true,
              },
            })),
            { session },
          );
        }
        await commandsCol.insertOne(
          {
            _id: `${space}/${commandKey}`,
            space,
            token: commandKey,
            result: { ...result, fingerprint },
            at: new Date().toISOString(),
          },
          { session },
        );
        newRevision = updated.revision;
      });
    } catch (error) {
      const concurrent = await readDuplicate();
      if (concurrent) return replay(concurrent);
      throw error;
    } finally {
      await session.endSession();
    }

    if (newRevision !== null) {
      return { ...snap, revision: newRevision, result };
    }
  }
  throw new FleetError(
    "The desk changed while saving. Refresh and try again.",
    409,
  );
}

// --- Receipts (lib/receipts.mjs) ---

export async function mongoLookupReceipt(handle, space, commandKey) {
  const db = await handle.getDb();
  const row = await db
    .collection("fleet_commands")
    .findOne({ _id: `${space}/${commandKey}` });
  if (!row) return { status: "unconfirmed" };
  const result =
    typeof row.result === "string" ? JSON.parse(row.result) : row.result;
  if (result.discarded) return { status: "discarded" };
  return {
    status: "confirmed",
    operation: result.operation,
    id: result.id,
    at: row.at,
  };
}

export async function mongoDiscardIfUnconfirmed(handle, space, commandKey) {
  const db = await handle.getDb();
  await db.collection("fleet_commands").updateOne(
    { _id: `${space}/${commandKey}` },
    {
      $setOnInsert: {
        _id: `${space}/${commandKey}`,
        space,
        token: commandKey,
        result: { discarded: true },
        at: new Date().toISOString(),
      },
    },
    { upsert: true },
  );
  return mongoLookupReceipt(handle, space, commandKey);
}

// --- Staff & Auth (lib/access.js & app/api/staff/route.js) ---

export async function mongoClaimOwnerIfEmpty(handle, email, uid, name) {
  const db = await handle.getDb();
  const col = db.collection("fleet_staff");
  const count = await col.estimatedDocumentCount();
  if (count > 0) return;
  await col.updateOne(
    { _id: email },
    {
      $setOnInsert: {
        _id: email,
        email,
        user_id: uid,
        name,
        role: "Owner",
        password_hash: null,
      },
    },
    { upsert: true },
  );
}

export async function mongoFindStaffForActor(handle, uid, email) {
  const db = await handle.getDb();
  const col = db.collection("fleet_staff");
  const byUid = await col.findOne({ user_id: uid });
  if (byUid) return byUid;
  return col.findOne({ email, user_id: null });
}

export async function mongoBindStaffUserId(handle, email, uid) {
  const db = await handle.getDb();
  await db
    .collection("fleet_staff")
    .updateOne({ email, user_id: null }, { $set: { user_id: uid } });
}

export async function mongoListStaff(handle) {
  const db = await handle.getDb();
  return db
    .collection("fleet_staff")
    .find({}, { projection: { _id: 0, email: 1, name: 1, role: 1 } })
    .sort({ name: 1 })
    .toArray();
}

export async function mongoGetStaffRole(handle, email) {
  const db = await handle.getDb();
  const doc = await db
    .collection("fleet_staff")
    .findOne({ email }, { projection: { role: 1 } });
  return doc?.role ?? null;
}

export async function mongoDeleteStaff(handle, email) {
  const db = await handle.getDb();
  await db
    .collection("fleet_staff")
    .deleteOne({ email, role: { $ne: "Owner" } });
}

export async function mongoUpsertStaff(handle, email, name, role) {
  const db = await handle.getDb();
  const col = db.collection("fleet_staff");
  const existing = await col.findOne({ email }, { projection: { role: 1 } });
  if (existing?.role === "Owner") return;
  await col.updateOne(
    { _id: email },
    {
      $set: { email, name, role },
      $setOnInsert: { user_id: null, password_hash: null },
    },
    { upsert: true },
  );
}

// --- Video Uploads (lib/video-store.mjs) ---

export async function mongoGetVideoSession(handle, space, ref) {
  const db = await handle.getDb();
  const row = await db
    .collection("fleet_video_uploads")
    .findOne({ _id: `${space}/${ref}` });
  if (!row) return null;
  const manifest =
    typeof row.manifest === "string" ? JSON.parse(row.manifest) : row.manifest;
  const parts =
    typeof row.parts === "string" ? JSON.parse(row.parts) : row.parts;
  return {
    uploadId: row.upload_id,
    ...manifest,
    parts: parts || {},
    started: row.started,
  };
}

export async function mongoDeleteVideoSession(handle, space, ref, uploadId) {
  const db = await handle.getDb();
  await db
    .collection("fleet_video_uploads")
    .deleteOne({ _id: `${space}/${ref}`, upload_id: uploadId });
}

export async function mongoInsertVideoSession(
  handle,
  space,
  ref,
  uploadId,
  manifest,
  started,
) {
  const db = await handle.getDb();
  const res = await db.collection("fleet_video_uploads").updateOne(
    { _id: `${space}/${ref}` },
    {
      $setOnInsert: {
        _id: `${space}/${ref}`,
        space,
        token: ref,
        upload_id: uploadId,
        manifest,
        parts: {},
        started,
      },
    },
    { upsert: true },
  );
  return { changes: res.upsertedCount ?? 0 };
}

export async function mongoDeleteExpiredVideoSessions(handle, cutoff) {
  const db = await handle.getDb();
  await db
    .collection("fleet_video_uploads")
    .deleteMany({ started: { $lt: cutoff } });
}

export async function mongoUpdateVideoPart(
  handle,
  space,
  ref,
  uploadId,
  partNumber,
  partData,
) {
  const db = await handle.getDb();
  const res = await db.collection("fleet_video_uploads").updateOne(
    { _id: `${space}/${ref}`, upload_id: uploadId },
    { $set: { [`parts.p${partNumber}`]: partData } },
  );
  return { changes: res.matchedCount ?? 0 };
}

// --- Password Authentication & Sessions (MongoDB Atlas) ---

export async function mongoHasAnyPassword(handle) {
  const db = await handle.getDb();
  const doc = await db
    .collection("fleet_staff")
    .findOne(
      { password_hash: { $type: "string", $ne: "" } },
      { projection: { _id: 1 } },
    );
  return Boolean(doc);
}

export async function mongoSetupOwner(handle, { identifier, name, password }) {
  const cleanId = String(identifier || "").trim().toLowerCase();
  const cleanName = String(name || "").trim().slice(0, 120) || "Owner";
  if (!cleanId || cleanId.length < 3) {
    throw new FleetError("Enter a valid username or email (at least 3 characters).", 400);
  }
  if (!password || String(password).length < 6) {
    throw new FleetError("Password must be at least 6 characters.", 400);
  }
  const hasPw = await mongoHasAnyPassword(handle);
  if (hasPw) {
    throw new FleetError("An owner account is already configured. Please sign in.", 403);
  }
  const db = await handle.getDb();
  const col = db.collection("fleet_staff");
  const isEmail = cleanId.includes("@");
  const email = isEmail ? cleanId : `${cleanId}@happycars.local`;
  const username = cleanId;
  const password_hash = hashPassword(String(password));

  // If an Owner doc already exists without a password, attach password to it
  const existingOwner = await col.findOne({ role: "Owner" });
  if (existingOwner) {
    await col.updateOne(
      { _id: existingOwner._id },
      {
        $set: {
          username,
          name: cleanName || existingOwner.name || "Owner",
          password_hash,
        },
      },
    );
    return {
      email: existingOwner.email,
      username,
      name: cleanName || existingOwner.name || "Owner",
      role: "Owner",
    };
  }

  await col.updateOne(
    { _id: email },
    {
      $set: {
        email,
        username,
        name: cleanName,
        role: "Owner",
        password_hash,
      },
      $setOnInsert: { user_id: `pwd:${username}` },
    },
    { upsert: true },
  );
  return { email, username, name: cleanName, role: "Owner" };
}

export async function mongoAuthenticateStaff(handle, identifier, password) {
  const cleanId = String(identifier || "").trim().toLowerCase();
  if (!cleanId || !password) {
    throw new FleetError("Enter your username/email and password.", 400);
  }
  const db = await handle.getDb();
  const staff = await db.collection("fleet_staff").findOne({
    $or: [{ username: cleanId }, { email: cleanId }],
  });
  if (!staff || !staff.password_hash) {
    throw new FleetError("Invalid username/email or password.", 401);
  }
  if (!verifyPassword(String(password), staff.password_hash)) {
    throw new FleetError("Invalid username/email or password.", 401);
  }
  return {
    email: staff.email,
    username: staff.username || staff.email,
    name: staff.name || staff.email,
    role: staff.role,
  };
}

export async function mongoCreateSession(handle, user, ttlDays = 14) {
  const token = randomBytes(32).toString("hex");
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);
  const db = await handle.getDb();
  await db.collection("fleet_sessions").insertOne({
    _id: tokenHash,
    email: user.email,
    username: user.username || user.email,
    createdAt: now,
    expiresAt,
  });
  return { token, expiresAt };
}

export async function mongoGetSessionUser(handle, token) {
  if (!token || typeof token !== "string") return null;
  const tokenHash = hashSessionToken(token);
  const db = await handle.getDb();
  const session = await db.collection("fleet_sessions").findOne({ _id: tokenHash });
  if (!session) return null;
  if (session.expiresAt && new Date(session.expiresAt).getTime() <= Date.now()) {
    await db.collection("fleet_sessions").deleteOne({ _id: tokenHash });
    return null;
  }
  const staff = await db.collection("fleet_staff").findOne(
    { email: session.email },
    { projection: { email: 1, username: 1, name: 1, role: 1 } },
  );
  if (!staff) return null;
  return {
    email: staff.email,
    username: staff.username || staff.email,
    name: staff.name || staff.email,
    role: staff.role,
  };
}

export async function mongoDeleteSession(handle, token) {
  if (!token || typeof token !== "string") return;
  const tokenHash = hashSessionToken(token);
  const db = await handle.getDb();
  await db.collection("fleet_sessions").deleteOne({ _id: tokenHash });
}

export async function mongoSetStaffPassword(handle, email, password) {
  if (!password || String(password).length < 6) {
    throw new FleetError("Password must be at least 6 characters.", 400);
  }
  const db = await handle.getDb();
  const password_hash = hashPassword(String(password));
  await db
    .collection("fleet_staff")
    .updateOne({ email: String(email).trim().toLowerCase() }, { $set: { password_hash } });
}

const DIRECT_FNS = {
  readState: mongoReadState,
  commitCommand: mongoCommitCommand,
  lookupReceipt: mongoLookupReceipt,
  discardIfUnconfirmed: mongoDiscardIfUnconfirmed,
  claimOwnerIfEmpty: mongoClaimOwnerIfEmpty,
  findStaffForActor: mongoFindStaffForActor,
  bindStaffUserId: mongoBindStaffUserId,
  listStaff: mongoListStaff,
  getStaffRole: mongoGetStaffRole,
  deleteStaff: mongoDeleteStaff,
  upsertStaff: mongoUpsertStaff,
  getVideoSession: mongoGetVideoSession,
  deleteVideoSession: mongoDeleteVideoSession,
  insertVideoSession: mongoInsertVideoSession,
  deleteExpiredVideoSessions: mongoDeleteExpiredVideoSessions,
  updateVideoPart: mongoUpdateVideoPart,
};
