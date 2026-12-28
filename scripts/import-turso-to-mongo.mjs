// One-time idempotent import of exported Turso JSON data into MongoDB Atlas.
// Usage: node scripts/import-turso-to-mongo.mjs <path-to-turso-data.json>
import fs from "node:fs";
import { MongoClient } from "mongodb";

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
const file = process.argv[2];

if (!uri) throw new Error("MONGODB_URI is not set.");
if (!file || !fs.existsSync(file)) {
  throw new Error("Provide path to turso-data.json");
}

const raw = JSON.parse(fs.readFileSync(file, "utf8"));
const client = new MongoClient(uri);

async function run() {
  await client.connect();
  const db = client.db(dbName);

  // Ensure indexes
  await db.collection("fleet_records").createIndex({ space: 1, seq: 1 });
  await db.collection("fleet_records").createIndex({ space: 1, kind: 1 });
  await db.collection("fleet_commands").createIndex({ space: 1, at: -1 });
  await db.collection("fleet_staff").createIndex(
    { user_id: 1 },
    {
      unique: true,
      partialFilterExpression: { user_id: { $type: "string" } },
      name: "fleet_staff_user_id_unique",
    },
  );
  await db.collection("fleet_video_uploads").createIndex({ started: 1 });

  // 1. fleet_spaces
  const spaces = raw.fleet_spaces || [];
  if (spaces.length) {
    await db.collection("fleet_spaces").bulkWrite(
      spaces.map((s) => ({
        replaceOne: {
          filter: { _id: s.id },
          replacement: { _id: s.id, id: s.id, revision: Number(s.revision) },
          upsert: true,
        },
      })),
    );
  }

  // 2. fleet_records (preserve insertion order via seq)
  const records = raw.fleet_records || [];
  if (records.length) {
    await db.collection("fleet_records").bulkWrite(
      records.map((r, i) => ({
        replaceOne: {
          filter: { _id: `${r.space}/${r.kind}/${r.id}` },
          replacement: {
            _id: `${r.space}/${r.kind}/${r.id}`,
            space: r.space,
            kind: r.kind,
            id: r.id,
            data: typeof r.data === "string" ? JSON.parse(r.data) : r.data,
            seq: i + 1,
          },
          upsert: true,
        },
      })),
    );
  }

  // 3. fleet_commands
  const commands = raw.fleet_commands || [];
  if (commands.length) {
    await db.collection("fleet_commands").bulkWrite(
      commands.map((c) => ({
        replaceOne: {
          filter: { _id: `${c.space}/${c.token}` },
          replacement: {
            _id: `${c.space}/${c.token}`,
            space: c.space,
            token: c.token,
            result:
              typeof c.result === "string" ? JSON.parse(c.result) : c.result,
            at: c.at,
          },
          upsert: true,
        },
      })),
    );
  }

  // 4. fleet_staff
  const staff = raw.fleet_staff || [];
  if (staff.length) {
    await db.collection("fleet_staff").bulkWrite(
      staff.map((u) => ({
        replaceOne: {
          filter: { _id: u.email },
          replacement: {
            _id: u.email,
            email: u.email,
            user_id: u.user_id ?? null,
            name: u.name,
            role: u.role,
            password_hash: u.password_hash ?? null,
          },
          upsert: true,
        },
      })),
    );
  }

  // 5. fleet_video_uploads
  const uploads = raw.fleet_video_uploads || [];
  if (uploads.length) {
    await db.collection("fleet_video_uploads").bulkWrite(
      uploads.map((v) => ({
        replaceOne: {
          filter: { _id: `${v.space}/${v.token}` },
          replacement: {
            _id: `${v.space}/${v.token}`,
            space: v.space,
            token: v.token,
            upload_id: v.upload_id,
            manifest:
              typeof v.manifest === "string"
                ? JSON.parse(v.manifest)
                : v.manifest,
            parts:
              typeof v.parts === "string" ? JSON.parse(v.parts) : v.parts,
            started: Number(v.started),
          },
          upsert: true,
        },
      })),
    );
  }

  const counts = {};
  for (const col of [
    "fleet_spaces",
    "fleet_records",
    "fleet_commands",
    "fleet_staff",
    "fleet_video_uploads",
  ]) {
    counts[col] = await db.collection(col).countDocuments();
  }
  console.log(`Imported into MongoDB Atlas database "${dbName}":`, counts);
}

run()
  .catch((err) => {
    console.error("Import failed:", err);
    process.exitCode = 1;
  })
  .finally(() => client.close());
