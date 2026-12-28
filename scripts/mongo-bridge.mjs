// Local Node.js bridge for MongoDB Atlas so Cloudflare Workers / vinext dev
// can use the official `mongodb` driver and multi-document transactions over localhost HTTP.
import fs from "node:fs";
import http from "node:http";
import * as mongo from "../lib/db-mongo.mjs";

function loadDotEnv() {
  if (!fs.existsSync(".env")) return;
  for (const line of fs.readFileSync(".env", "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = val;
  }
}

loadDotEnv();

const uri = process.env.MONGODB_URI;
const dbName = process.env.MONGODB_DB || "happycars";
const port = Number(process.env.MONGO_BRIDGE_PORT || 4101);
const host = "127.0.0.1";

if (!uri) {
  console.error("MONGODB_URI is not set in .env");
  process.exit(1);
}

const handle = mongo.createMongoHandle(uri, dbName);

const DISPATCH = {
  readState: (args) => mongo.mongoReadState(handle, ...args),
  commitCommand: (args) => mongo.mongoCommitCommand(handle, ...args),
  lookupReceipt: (args) => mongo.mongoLookupReceipt(handle, ...args),
  discardIfUnconfirmed: (args) => mongo.mongoDiscardIfUnconfirmed(handle, ...args),
  claimOwnerIfEmpty: (args) => mongo.mongoClaimOwnerIfEmpty(handle, ...args),
  findStaffForActor: (args) => mongo.mongoFindStaffForActor(handle, ...args),
  bindStaffUserId: (args) => mongo.mongoBindStaffUserId(handle, ...args),
  listStaff: (args) => mongo.mongoListStaff(handle, ...args),
  getStaffRole: (args) => mongo.mongoGetStaffRole(handle, ...args),
  deleteStaff: (args) => mongo.mongoDeleteStaff(handle, ...args),
  upsertStaff: (args) => mongo.mongoUpsertStaff(handle, ...args),
  getVideoSession: (args) => mongo.mongoGetVideoSession(handle, ...args),
  deleteVideoSession: (args) => mongo.mongoDeleteVideoSession(handle, ...args),
  insertVideoSession: (args) => mongo.mongoInsertVideoSession(handle, ...args),
  deleteExpiredVideoSessions: (args) =>
    mongo.mongoDeleteExpiredVideoSessions(handle, ...args),
  updateVideoPart: (args) => mongo.mongoUpdateVideoPart(handle, ...args),
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET" && req.url === "/health") {
    try {
      const db = await handle.getDb();
      await db.command({ ping: 1 });
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, db: dbName }));
    } catch (err) {
      res.writeHead(500);
      res.end(JSON.stringify({ ok: false, error: err?.message }));
    }
    return;
  }

  if (req.method === "POST" && req.url === "/rpc") {
    try {
      const body = JSON.parse(await readBody(req));
      const fn = DISPATCH[body?.fn];
      if (!fn) {
        res.writeHead(400);
        res.end(JSON.stringify({ error: `Unknown RPC method: ${body?.fn}` }));
        return;
      }
      const data = await fn(Array.isArray(body.args) ? body.args : []);
      res.writeHead(200);
      res.end(JSON.stringify({ ok: true, data }));
    } catch (err) {
      const status =
        typeof err?.status === "number" && err.status >= 400 && err.status < 600
          ? err.status
          : 500;
      res.writeHead(status);
      res.end(
        JSON.stringify({
          ok: false,
          error: err?.message || "MongoDB bridge error.",
          status,
          isFleetError: err?.name === "FleetError" || typeof err?.status === "number",
        }),
      );
    }
    return;
  }

  res.writeHead(404);
  res.end(JSON.stringify({ error: "Not found" }));
});

server.listen(port, host, async () => {
  try {
    const db = await handle.getDb();
    await db.command({ ping: 1 });
    console.log(
      `MongoDB Atlas bridge listening at http://${host}:${port} (db: ${dbName})`,
    );
  } catch (err) {
    console.error("MongoDB Atlas bridge failed initial ping:", err?.message);
  }
});
