import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import {
  startAddress,
  workspacePath,
  callbackAddress,
  acceptCallback,
  APP_ID,
  SITE_ORIGIN,
  MOBILE_VERSION,
} from "../../lib/mobile-links.mjs";
const state = "a".repeat(32),
  now = Date.now(),
  p = { state, at: now };
test("a mobile return consumes only the expected, time-bound navigation reference", () => {
  assert.equal(new URL(startAddress(state)).origin, SITE_ORIGIN);
  assert.ok(acceptCallback(callbackAddress(state), p, now));
  for (const raw of [
    callbackAddress("b".repeat(32)),
    callbackAddress(state) + "&url=https://other.invalid",
    callbackAddress(state) + "#other",
    APP_ID + "://session.other/return?state=" + state,
  ])
    assert.equal(acceptCallback(raw, p, now), false);
  assert.equal(acceptCallback(callbackAddress(state), null, now), false);
  assert.equal(acceptCallback(callbackAddress(state), p, now + 601000), false);
  assert.throws(() => startAddress("//invalid"));
});
test("workspace destinations are fixed and both platforms ship the same app and version", () => {
  assert.equal(workspacePath("new", "live"), "/?space=live#new-booking");
  assert.equal(
    workspacePath("https://other.invalid", "unknown"),
    "/?space=live#dashboard",
  );
  const config = JSON.parse(readFileSync("capacitor.config.json", "utf8"));
  assert.equal(config.appId, APP_ID);
  assert.ok(!config.server?.url);
  assert.equal(
    JSON.parse(readFileSync("package.json", "utf8")).version,
    MOBILE_VERSION,
  );
  for (const path of [
    "ios/App/App/Info.plist",
    "android/app/src/main/AndroidManifest.xml",
  ])
    assert.ok(readFileSync(path, "utf8").includes(APP_ID));
  for (const name of [
    "www",
    "android/app/src/main/assets/public",
    "ios/App/App/public",
  ]) {
    assert.ok(existsSync(name + "/index.html"));
    assert.ok(existsSync(name + "/app.js"));
    assert.ok(!existsSync(name + "/api"));
    assert.ok(!existsSync(name + "/rental-agreement.pdf"));
  }
});
