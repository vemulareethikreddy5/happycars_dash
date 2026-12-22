import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve, sep } from "node:path";
import assert from "node:assert/strict";
const root = dirname(fileURLToPath(import.meta.url));
const lines = readFileSync(resolve(root, "SHA256SUMS"), "utf8").trimEnd().split("\n");
const seen = new Set();
for (const line of lines) {
  const match = /^([0-9a-f]{64})  (.+)$/.exec(line);
  assert(match, "Invalid SHA256SUMS entry");
  const [, sha, path] = match;
  const dest = resolve(root,path);
  assert(dest.startsWith(root+sep) && !seen.has(path), "Unexpected path " + path);
  seen.add(path);
  const hash = createHash("sha256").update(readFileSync(dest)).digest("hex");
  assert.equal(hash, sha, "Missing or modified file " + path);
}
const manifest = JSON.parse(readFileSync(resolve(root,"release.json"),"utf8"));
console.log("Happy Cars Hyderabad", manifest.version, "·", seen.size, "files verified");
console.log("Source commit", manifest.sourceCommit);
