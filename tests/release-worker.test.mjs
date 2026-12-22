import { registerCars } from "./support.mjs";
// Run after a production web build. All records and uploads are confined to fresh
// in-memory D1/R2 bindings. Identity is supplied at the local dispatch boundary.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { Miniflare } from "miniflare";
import { bill, carStatus, ITEMS, DAY } from "../lib/fleet.mjs";

test("production Worker: authenticated Live booking across staff clients, evidence, receipts, financial and scheduling races", async () => {
  const root = resolve("dist/server"),
    names = readdirSync(root, { recursive: true }).filter(
      (n) => n.endsWith(".js") && n !== "index.js",
    );
  const owner = "owner@example.invalid",
    desk = "desk@example.invalid",
    hand = "handover@example.invalid",
    accounts = "accounts@example.invalid";
  const mf = new Miniflare({
    modulesRoot: root,
    modules: ["index.js", ...names].map((n) => ({
      type: "ESModule",
      path: join(root, n),
    })),
    compatibilityDate: "2026-05-15",
    compatibilityFlags: ["nodejs_compat"],
    d1Databases: ["DB"],
    r2Buckets: ["BUCKET"],
    bindings: { FLEET_OWNER_EMAIL: owner },
  });
  const now = Date.now();
  async function dispatch(path, who, options = {}) {
    const headers = new Headers(options.headers);
    if (who) {
      headers.set("oai-authenticated-user-id", who.split("@")[0]);
      headers.set("oai-authenticated-user-email", who);
    }
    if (options.body instanceof FormData) {
      const wire = new Request("http://fleet.test" + path, {
        ...options,
        headers,
      });
      return mf.dispatchFetch(wire.url, {
        method: wire.method,
        headers: Object.fromEntries(wire.headers),
        body: new Uint8Array(await wire.arrayBuffer()),
      });
    }
    return mf.dispatchFetch("http://fleet.test" + path, {
      ...options,
      headers,
    });
  }
  async function jsonReq(path, who, body, expected = 200) {
    const opts = body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {};
    const r = await dispatch(path, who, opts);
    const data = await r.json();
    assert.equal(r.status, expected, data.error || path);
    assert.match(r.headers.get("cache-control"), /no-store/);
    return data;
  }
  const workspace = (who) => jsonReq("/api/workspace?space=live", who);
  const post = (who, op, payload, token = crypto.randomUUID(), status = 200) =>
    jsonReq(
      "/api/workspace",
      who,
      { space: "live", op, payload, token },
      status,
    );
  try {
    const db = await mf.getD1Database("DB");
    for (const f of readdirSync("drizzle")
      .filter((n) => n.endsWith(".sql"))
      .sort()) {
      const sql = readFileSync(join("drizzle", f), "utf8")
        .split("--> statement-breakpoint")
        .map((t) => t.trim())
        .filter(Boolean);
      await db.batch(sql.map((s) => db.prepare(s)));
    }
    await jsonReq("/api/workspace?space=live", null, null, 401);
    await jsonReq("/api/workspace?space=live", desk, null, 403);
    const first = await workspace(owner);
    assert.equal(first.user.role, "Owner");
    assert.equal((await jsonReq("/api/workspace", owner)).space, "live");
    assert.deepEqual(first.state.bookings, []);
    const old = await dispatch("/?space=demo", owner, { redirect: "manual" });
    assert.equal(old.status, 303);
    assert.equal(old.headers.get("location"), "/?space=live#dashboard");
    await jsonReq("/api/workspace?space=demo", owner, null, 400);
    await jsonReq("/api/workspace", owner, {
      space: "demo", op: "customer", payload: { name: "Wrong space" }, token: crypto.randomUUID(),
    }, 400);
    await jsonReq("/api/receipts?space=demo&reference=old", owner, null, 400);
    await jsonReq("/api/media?key=demo%2FHC0001%2Ftest", owner, null, 400);
    assert.deepEqual((await workspace(owner)).state, first.state);
    for (const [email, role] of [
      [desk, "Booking desk"],
      [hand, "Handover"],
      [accounts, "Accounts"],
    ]) {
      await jsonReq("/api/staff", owner, { email, name: role, role });
    }
    const page = await dispatch("/", desk),
      html = await page.text();
    assert.doesNotMatch(html, /Demo workspace|booking-walkthrough|Innova return demonstration/i);
    assert.match(page.headers.get("cache-control"), /no-store/);
    assert.equal((html.match(/<link[^>]+rel="manifest"/g) || []).length, 1);
    assert.match(
      html,
      /<link[^>]+rel="manifest"[^>]+crossorigin="use-credentials"/i,
    );
    const vehicle = await post(owner, "car", {
      name: "Toyota Innova Crysta",
      variant: "QA unit",
      plate: "QA INNOVA",
      odo: 12000,
    });
    const carId = vehicle.result.id,
      rates = await post(owner, "rate", {
        carId,
        label: "24 hours / 300 km",
        hours: 24,
        km: 300,
        base: 4499,
        extra: 16,
        activate: true,
      });
    const rateId = rates.state.cars.find((c) => c.id === carId).rates[0].id;
    const slot = {
      start: new Date(now).toISOString(),
      end: new Date(now + DAY).toISOString(),
    };
    const order = {
      ...slot,
      carId,
      rateId,
      newCustomer: {
        name: "QA renter",
        checked: true,
      },
      advance: 1000,
      method: "UPI",
    };
    const token = crypto.randomUUID(),
      bookingId = (await post(desk, "reserve", order, token)).result.id;
    assert.equal(bookingId, "HC0001");
    assert.equal(
      (await post(desk, "reserve", order, token)).result.id,
      bookingId,
    );
    const jpg = readFileSync("public/assets/innova.jpg"),
      uploadToken = crypto.randomUUID();
    async function upload() {
      const form = new FormData();
      for (const [k, v] of Object.entries({
        space: "live",
        booking: bookingId,
        kind: "Pickup evidence",
        token: uploadToken,
      }))
        form.set(k, v);
      form.set(
        "file",
        new Blob([jpg], { type: "image/jpeg" }),
        "qa-inspection.jpg",
      );
      const r = await dispatch("/api/media", hand, {
        method: "POST",
        body: form,
      });
      const out = await r.json();
      assert.equal(r.status, 200, out.error);
      return out.state.bookings.find((b) => b.id === bookingId).media;
    }
    let media = await upload();
    assert.equal(media.length, 1);
    assert.deepEqual(await upload(), media);
    const url = "/api/media?key=" + encodeURIComponent(media[0].id);
    await jsonReq(url, null, null, 401);
    await jsonReq(url, accounts, null, 403);
    const photo = await dispatch(url, desk);
    assert.equal(photo.status, 200);
    assert.match(photo.headers.get("cache-control"), /no-store/);
    assert.deepEqual(Buffer.from(await photo.arrayBuffer()), jpg);
    const range = await dispatch(url, hand, {
      headers: { Range: "bytes=0-15" },
    });
    assert.equal(range.status, 206);
    assert.deepEqual(
      Buffer.from(await range.arrayBuffer()),
      jpg.subarray(0, 16),
    );
    const handover = {
      bookingId,
      checked: true,
      reference1: "0000000001",
      reference2: "0000000002",
      bike: "",
      parking: "Madhapur bay 1",
      items: ITEMS,
      odo: 12000,
      fuel: "Full",
      ack: "QA renter",
    };
    await post(
      hand,
      "handover",
      { ...handover, customItems: ["Camera", "camera"] },
      crypto.randomUUID(),
      400,
    );
    await post(hand, "handover", handover);
    const returned = {
      bookingId,
      odo: 12365,
      fuel: "Full",
      ack: "QA renter",
      charges: {},
      disposition: "Available",
    };
    await post(hand, "return", returned);
    await post(hand, "release", {
      bookingId,
      items: ITEMS,
      to: "QA renter",
    });
    for (const who of [desk, hand, owner]) {
      const s = (await workspace(who)).state,
        b = s.bookings.find((x) => x.id === bookingId),
        q = bill(b);
      assert.deepEqual(
        [q.distance, q.excess, q.excessFee, q.total, q.paid, q.due],
        [365, 65, 1040, 5539, 1000, 4539],
      );
      assert.deepEqual(b.media, media);
      assert.equal(
        carStatus(
          s,
          s.cars.find((c) => c.id === carId),
        ),
        "Available",
      );
      assert.ok(
        b.custody.items.every(
          (i) => i.to === "QA renter" && i.releasedAt && i.releasedBy,
        ),
      );
    }
    const advanceToken = crypto.randomUUID(),
      payment = { bookingId, amount: 500, method: "UPI" };
    await post(accounts, "payment", payment, advanceToken);
    await post(accounts, "payment", payment, advanceToken);
    assert.equal(
      bill(
        (await workspace(owner)).state.bookings.find((b) => b.id === bookingId),
      ).paid,
      1500,
    );
    await post(
      accounts,
      "payment",
      { ...payment, amount: 600 },
      advanceToken,
      409,
    );
    const discarded = crypto.randomUUID();
    assert.equal(
      (
        await jsonReq("/api/receipts", accounts, {
          space: "live",
          reference: discarded,
        })
      ).status,
      "discarded",
    );
    await post(accounts, "payment", payment, discarded, 409);
    assert.equal(
      (
        await jsonReq(
          "/api/receipts?space=live&reference=" + advanceToken,
          accounts,
        )
      ).status,
      "confirmed",
    );
    assert.equal(
      (
        await jsonReq(
          "/api/receipts?space=live&reference=" + advanceToken,
          hand,
        )
      ).status,
      "unconfirmed",
    );
    const paidEntry = (await workspace(owner)).state.bookings.find(
      (b) => b.id === bookingId,
    ).payments[0];
    const proofRef = crypto.randomUUID();
    async function paymentImage() {
      const form = new FormData();
      for (const [k, v] of Object.entries({
        space: "live",
        booking: bookingId,
        kind: "Payment screenshot",
        paymentId: paidEntry.id,
        token: proofRef,
      }))
        form.set(k, v);
      form.set(
        "file",
        new Blob([jpg], { type: "image/jpeg" }),
        "payment-test.jpg",
      );
      const response = await dispatch("/api/media", accounts, {
        method: "POST",
        body: form,
      });
      const out = await response.json();
      assert.equal(response.status, 200, out.error);
      const files = out.state.bookings.find((b) => b.id === bookingId).media;
      assert.equal(files.length, 1);
      assert.equal(files[0].paymentId, paidEntry.id);
      assert.equal(files[0].kind, "Payment screenshot");
      return files[0].id;
    }
    const proof = await paymentImage();
    assert.equal(await paymentImage(), proof);
    const proofUrl = "/api/media?key=" + encodeURIComponent(proof);
    assert.equal((await dispatch(proofUrl, accounts)).status, 200);
    await jsonReq(proofUrl, null, null, 401);
    const confirmed = (await workspace(owner)).state.bookings.find(
      (b) => b.id === bookingId,
    );
    assert.equal(confirmed.handover.agreement, "");
    assert.equal(confirmed.handover.reference2, "0000000002");
    const edit = {
      bookingId,
      changes: { "handover.agreement": "Late A4 file 1" },
      before: { "handover.agreement": "" },
    };
    await post(accounts, "correct", edit, crypto.randomUUID(), 400);
    await post(hand, "correct", edit);
    const viewed = (await workspace(owner)).state;
    assert.equal(
      viewed.bookings.find((b) => b.id === bookingId).handover.agreement,
      "Late A4 file 1",
    );
    const notification = viewed.edits.at(-1);
    assert.equal(notification.readAt, null);
    assert.equal(notification.actor, hand);
    assert.equal(notification.changes[0].before, "");
    assert.equal(notification.changes[0].after, "Late A4 file 1");
    await post(
      desk,
      "readEdit",
      { id: notification.id },
      crypto.randomUUID(),
      403,
    );
    await post(owner, "readEdit", { id: notification.id });
    assert.ok((await workspace(owner)).state.edits.at(-1).readAt);
    for (const [kind, target] of [
      ["Customer document", confirmed.customerId],
      ["Pickup fuel range", bookingId],
      ["Signed agreement", bookingId],
    ]) {
      const form = new FormData();
      for (const [key, value] of Object.entries({
        space: "live",
        booking: target,
        kind,
        token: crypto.randomUUID(),
      }))
        form.set(key, value);
      const isPDF = kind !== "Pickup fuel range";
      const file = isPDF
        ? readFileSync("public/assets/rental-agreement.pdf")
        : jpg;
      form.set(
        "file",
        new Blob([file], { type: isPDF ? "application/pdf" : "image/jpeg" }),
        isPDF ? "test-paper.pdf" : "fuel.jpg",
      );
      const response = await dispatch("/api/media", hand, {
        method: "POST",
        body: form,
      });
      const out = await response.json();
      assert.equal(response.status, 200, out.error);
      const collection = target === bookingId ? "bookings" : "customers";
      const entry = out.state[collection]
        .find((x) => x.id === target)
        .media.at(-1);
      assert.equal(entry.kind, kind);
      const link = "/api/media?key=" + encodeURIComponent(entry.id);
      await jsonReq(link, null, null, 401);
      await jsonReq(link, accounts, null, 403);
      const stored = await dispatch(link, desk);
      assert.match(stored.headers.get("cache-control"), /no-store/);
      assert.deepEqual(Buffer.from(await stored.arrayBuffer()), file);
      const restricted = (await workspace(accounts)).state;
      assert.deepEqual(restricted.edits, []);
      assert.equal(
        restricted.customers.find((c) => c.id === confirmed.customerId).media
          .length,
        0,
      );
      assert.ok(!JSON.stringify(restricted).includes(entry.id));
    }
    await registerCars(first.state, (op, payload) => post(owner, op, payload), "fortuner-black", "fortuner-white");
    const future = {
      start: new Date(now + 30 * DAY).toISOString(),
      end: new Date(now + 31 * DAY).toISOString(),
      carId: "fortuner-black",
      rateId: "r24",
      customerId: confirmed.customerId,
    };
    const race = await Promise.all(
      [desk, owner].map((who) =>
        dispatch("/api/workspace", who, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            space: "live",
            op: "reserve",
            payload: future,
            token: crypto.randomUUID(),
          }),
        }),
      ),
    );
    assert.deepEqual(
      race.map((r) => r.status),
      [200, 200],
    );
    await post(desk, "reserve", { ...future, carId: "fortuner-white" });
    await jsonReq("/api/workspace?space=live", null, null, 401);
    await jsonReq(url, null, null, 401);
    const after = await workspace(owner);
    assert.equal(
      after.state.bookings.filter(
        (b) => b.carId === "fortuner-black" && b.start === future.start,
      ).length,
      2,
    );
  } finally {
    await mf.dispose();
  }
});
