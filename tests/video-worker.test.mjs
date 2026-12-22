import { registerCars, order } from "./support.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { openAsBlob, readFileSync, readdirSync } from "node:fs";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { Miniflare } from "miniflare";
import { sendVideo } from "../lib/video-client.mjs";
import {
  MAX_FILE,
  MAX_VIDEO,
  VIDEO_PART,
  fileProblem,
  MB,
} from "../lib/media-types.mjs";

test("file limits apply independently to videos, images and PDFs", () => {
  for (const type of [
    "video/quicktime",
    "video/mp4",
    "video/x-m4v",
    "video/webm",
    "video/3gpp",
  ]) {
    assert.equal(fileProblem({ type, size: MAX_VIDEO }), "");
    assert.match(fileProblem({ type, size: MAX_VIDEO + 1 }), /500 MB/);
    assert.match(fileProblem({ type, size: MAX_VIDEO }, true), /photo/);
  }
  for (const type of ["image/jpeg", "application/pdf"]) {
    assert.equal(fileProblem({ type, size: MAX_FILE }), "");
    assert.match(fileProblem({ type, size: MAX_FILE + 1 }), /35 MB/);
  }
});

test("production video path resumes exact saved parts, validates content, protects access and physically deletes once", async (t) => {
  const root = resolve("dist/server");
  const moduleNames = readdirSync(root, { recursive: true }).filter(
    (n) => n.endsWith(".js") && n !== "index.js",
  );
  const owner = "owner@example.invalid",
    staff = "hand@example.invalid",
    accounts = "accounts@example.invalid";
  const mf = new Miniflare({
    modulesRoot: root,
    modules: ["index.js", ...moduleNames].map((n) => ({
      type: "ESModule",
      path: join(root, n),
    })),
    compatibilityDate: "2026-05-15",
    compatibilityFlags: ["nodejs_compat"],
    d1Databases: ["DB"],
    r2Buckets: ["BUCKET"],
    bindings: { FLEET_OWNER_EMAIL: owner },
  });
  const space = "live",
    booking = "HC0001",
    kind = "Pickup evidence";
  async function request(who, path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (who) {
      headers["oai-authenticated-user-id"] = who.split("@")[0];
      headers["oai-authenticated-user-email"] = who;
    }
    return mf.dispatchFetch("https://fleet.test" + path, { ...opts, headers });
  }
  async function action(who, path, body, expected = 200) {
    const r = await request(
      who,
      path,
      body
        ? {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
        : {},
    );
    const j = await r.json();
    assert.equal(r.status, expected, j.error || path);
    return j;
  }
  try {
    const db = await mf.getD1Database("DB"),
      store = await mf.getR2Bucket("BUCKET");
    for (const m of readdirSync("drizzle")
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      const sql = readFileSync(join("drizzle", m), "utf8")
        .split("--> statement-breakpoint")
        .map((s) => s.trim())
        .filter(Boolean);
      await db.batch(sql.map((q) => db.prepare(q)));
    }
    const initial = await action(owner, "/api/workspace");
    const post = (op, payload) => action(owner, "/api/workspace", {
      space, op, payload, token: crypto.randomUUID(),
    });
    await registerCars(initial.state, post, "innova");
    const first = await post("reserve", order());
    for (const [email, role] of [
      [staff, "Handover"],
      [accounts, "Accounts"],
    ])
      await action(owner, "/api/staff", { email, name: role, role });
    const start = {
      space,
      booking,
      kind,
      action: "start",
      name: "test.mp4",
      token: crypto.randomUUID(),
      mime: "video/mp4",
      size: MAX_VIDEO + 1,
    };
    await action(null, "/api/video", start, 401);
    await action(accounts, "/api/video", start, 403);
    await action(staff, "/api/video", start, 413);
    await action(
      staff,
      "/api/video",
      { ...start, kind: "Payment screenshot" },
      400,
    );
    const file = process.env.HC_VIDEO_FIXTURE
      ? await openAsBlob(process.env.HC_VIDEO_FIXTURE, { type: "video/mp4" })
      : new Blob(
          [
            new Uint8Array([0, 0, 0, 24]),
            "ftypisom",
            new Uint8Array(2 * VIDEO_PART + 1),
          ],
          { type: "video/mp4" },
        );
    Object.defineProperty(file, "name", { value: "walkaround.mp4" });
    let paused = true,
      skipFinishOnce = true,
      firstRequest,
      final,
      secondStarts = 0;
    const parts = [],
      messages = [];
    t.mock.method(globalThis, "fetch", async (url, opts) => {
      assert.equal(url, "/api/video");
      const body = opts.body;
      if (body instanceof Blob) {
        const part = Number(opts.headers["X-HC-Part"]);
        assert.ok(body.size <= VIDEO_PART);
        if (part === 2 && paused) throw Error("Connection interrupted");
        parts.push(part);
        const bytes = new Uint8Array(await body.arrayBuffer());
        const r = await request(staff, url, { ...opts, body: bytes });
        if (!r.ok)
          throw Object.assign(Error((await r.json()).error), {
            definitive: true,
          });
        return r;
      }
      const json = JSON.parse(body);
      if (json.action === "start") {
        if (!firstRequest) firstRequest = json;
        else {
          secondStarts++;
          assert.equal(json.token, firstRequest.token);
        }
      }
      const r = await request(staff, url, opts);
      if (!r.ok)
        throw Object.assign(Error((await r.json()).error), {
          definitive: true,
        });
      if (json.action === "finish" && skipFinishOnce) {
        skipFinishOnce = false;
        await r.json();
        throw Error("Lost response after save");
      }
      return r;
    });
    const upload = () =>
      sendVideo(
        { space, requestScope: "live/" + staff },
        { file, kind, booking },
        (msg) => messages.push(msg),
      );
    await assert.rejects(upload(), /not confirmed/);
    assert.deepEqual(parts, [1]);
    const unfinished = await action(owner, "/api/workspace?space=live");
    const record = (s) => s.state.bookings.find((b) => b.id === booking);
    assert.deepEqual(record(unfinished).media, record(first).media);
    await action(
      staff,
      "/api/video",
      { action: "finish", space, token: firstRequest.token },
      409,
    );
    const bad = await request(staff, "/api/video", {
      method: "POST",
      headers: {
        "Content-Type": "application/octet-stream",
        "X-HC-Space": space,
        "X-HC-Token": firstRequest.token,
        "X-HC-Part": "2",
      },
      body: new Uint8Array(2),
    });
    assert.equal(bad.status, 400);
    await action(
      staff,
      "/api/video",
      { ...firstRequest, name: "different.mp4" },
      409,
    );
    paused = false;
    final = await upload();
    assert.equal(secondStarts, 1);
    assert.equal(parts.length, Math.ceil(file.size / VIDEO_PART));
    assert.equal(parts.filter((n) => n === 1).length, 1);
    assert.ok(messages.some((m) => m.includes("of ")));
    assert.equal(record(final).media.length, 1);
    const m = record(final).media[0];
    assert.equal(m.size, file.size);
    assert.equal((await store.head(m.id)).size, file.size);
    const count = await db
      .prepare("SELECT COUNT(*) AS n FROM fleet_video_uploads")
      .first();
    assert.equal(count.n, 0);
    const link = "/api/media?key=" + encodeURIComponent(m.id);
    assert.equal((await request(null, link)).status, 401);
    assert.equal((await request(accounts, link)).status, 403);
    const hash = async (source) => {
      const h = createHash("sha256");
      for await (const block of source) h.update(block);
      return h.digest("hex");
    };
    const full = await request(owner, link);
    assert.equal(full.status, 200);
    assert.equal(await hash(full.body), await hash(file.stream()));
    const seek = await request(owner, link, {
      headers: { Range: "bytes=" + (VIDEO_PART - 3) + "-" + (VIDEO_PART + 9) },
    });
    assert.equal(seek.status, 206);
    assert.deepEqual(
      new Uint8Array(await seek.arrayBuffer()),
      new Uint8Array(
        await file.slice(VIDEO_PART - 3, VIDEO_PART + 10).arrayBuffer(),
      ),
    );
    const del = {
      action: "delete",
      space,
      bookingId: booking,
      kind,
      name: m.name,
      mediaId: m.id,
      confirm: true,
    };
    await action(staff, "/api/video", del, 403);
    await action(owner, "/api/video", { ...del, confirm: false }, 400);
    await action(owner, "/api/video", { ...del, space: "retired" }, 400);
    await action(
      owner,
      "/api/workspace",
      { space, op: "deleteVideo", payload: del, token: crypto.randomUUID() },
      400,
    );
    assert.ok(await store.head(m.id));
    const removed = await action(owner, "/api/video", del);
    assert.equal(record(removed.saved).media.length, 0);
    await action(owner, "/api/video", del);
    const after = await action(owner, "/api/workspace?space=live");
    assert.equal(
      after.state.edits.filter((x) => x.action === "Video deleted").length,
      1,
    );
    assert.equal(after.state.edits.at(-1).actor, owner);
    assert.deepEqual(record(after).payments, record(first).payments);
    assert.deepEqual(record(after).custody, record(first).custody);
    assert.equal(await store.head(m.id), null);
    assert.equal((await request(owner, link)).status, 404);
    // Deleting older one-shot videos must leave the rest of the customer record intact.
    const customerId = record(after).customerId;
    async function legacyUpload(name, type, bytes) {
      const form = new FormData();
      for (const [k, v] of Object.entries({
        booking: customerId,
        kind: "Customer document",
        space,
        token: crypto.randomUUID(),
      }))
        form.set(k, v);
      form.set("file", new Blob([bytes], { type }), name);
      const wire = new Request("https://fleet.test/api/media", {
        method: "POST",
        body: form,
      });
      const r = await request(staff, "/api/media", {
        method: "POST",
        body: new Uint8Array(await wire.arrayBuffer()),
        headers: Object.fromEntries(wire.headers),
      });
      const out = await r.json();
      assert.equal(r.status, 200, out.error);
      return out.state.customers.find((c) => c.id === customerId).media.at(-1);
    }
    const old = await legacyUpload(
      "old.mp4",
      "video/mp4",
      file.slice(0, 10000),
    );
    const kept = await legacyUpload(
      "document.jpg",
      "image/jpeg",
      readFileSync("public/assets/innova.jpg"),
    );
    const removeCustomerDocument = (m) => ({
      ...del,
      bookingId: customerId,
      kind: m.kind,
      name: m.name,
      mediaId: m.id,
    });
    await action(owner, "/api/video", removeCustomerDocument(kept), 400);
    const result = await action(
      owner,
      "/api/video",
      removeCustomerDocument(old),
    );
    assert.deepEqual(
      result.saved.state.customers.find((c) => c.id === customerId).media,
      [kept],
    );
    assert.equal(await store.head(old.id), null);
    assert.ok(await store.head(kept.id));
    assert.equal(result.saved.state.edits.at(-1).customerId, customerId);
    t.diagnostic(
      "Passed with " +
        file.size / MB +
        " MiB in " +
        parts.length +
        " parts. Download hash verified and R2 object removed.",
    );
  } finally {
    await mf.dispose();
  }
});
