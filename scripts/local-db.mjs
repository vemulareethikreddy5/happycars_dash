// Offline preparation for a clean checkout. The target is always Wrangler's local emulator.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

process.chdir(fileURLToPath(new URL("../", import.meta.url)));
const config = "dist/server/wrangler.json";
assert(existsSync(config), "Run npm run build first.");
const migrations = readdirSync("drizzle").filter((f) => f.endsWith(".sql")).sort();
assert.equal(migrations.join(","), "0000_lethal_warbird.sql,0001_little_vapor.sql",
  "The schema changed. Apply pending local migrations in order and update this helper.");
function execute(...args) {
  const data = execFileSync(process.execPath, [
    "--import", "./scripts/sites-env.mjs", "./node_modules/wrangler/bin/wrangler.js",
    "d1", "execute", "DB", "--local", "--config", config,
    "--persist-to", ".wrangler/state", "--json", ...args
  ], { encoding: "utf8", env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
  const result = JSON.parse(data);
  assert(result.length && result.every((r) => r.success), "Local D1 preparation failed.");
  return result[0].results;
}
const rows = execute("--command", "SELECT name FROM sqlite_master WHERE type='table'");
const existing = new Set(rows.map((r) => r.name));
for (const file of migrations) {
  const path = "drizzle/" + file;
  const tables = [...readFileSync(path,"utf8").matchAll(/CREATE TABLE .(fleet_\w+)./gi)].map((m) => m[1]);
  assert(tables.length, "Unknown local schema file " + file);
  if (tables.every((name) => existing.has(name))) {
    console.log("Already present locally", file);
    continue;
  }
  assert(!tables.some((name) => existing.has(name)), "Partial schema detected. Inspect your local database.");
  execute("--file", path);
  console.log("Applied locally", file);
}
console.log("Local database ready. Run npm run dev on your workstation.");
