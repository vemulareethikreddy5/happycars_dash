import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import {
  runConfirmed,
  pendingRequest,
  clearRequest,
} from "../lib/client-requests.mjs";
import { completedTrip } from "./support.mjs";
import { carOf, customerOf } from "../lib/fleet.mjs";
import { invoiceData, invoiceText } from "../lib/invoice-share.mjs";
import { mediaRange } from "../lib/evidence.mjs";

test("lost response keeps the same reference across a manual retry without persisting customer fields", async () => {
  const scope = crypto.randomUUID(),
    payload = { bookingId: "HC0001", amount: 1000 },
    refs = [];
  await assert.rejects(
    runConfirmed(scope, "payment", payload, async (token) => {
      refs.push(token);
      throw Error("Network interrupted");
    }),
    /not confirmed/,
  );
  const ref = await pendingRequest(scope);
  assert.deepEqual(Object.keys(ref).sort(), ["hash", "token"]);
  await assert.rejects(
    runConfirmed(scope, "payment", { ...payload, amount: 1100 }, () =>
      assert.fail(),
    ),
    /previous save/,
  );
  assert.equal(
    await runConfirmed(
      scope,
      "payment",
      { amount: 1000, bookingId: "HC0001" },
      async (token) => {
        refs.push(token);
        return "ack";
      },
    ),
    "ack",
  );
  assert.equal(refs[0], refs[1]);
  assert.equal(await pendingRequest(scope), null);
  await assert.rejects(
    runConfirmed(scope, "reserve", {}, async () => {
      throw Object.assign(Error("Clash"), { definitive: true });
    }),
    /Clash/,
  );
  assert.equal(await pendingRequest(scope), null);
  await clearRequest(scope, crypto.randomUUID());
});

test("service worker caches only exact shell assets and refuses an HTML login page disguised as an asset", async () => {
  const events = {},
    resources = new Map(),
    cache = {
      async put(url, response) {
        resources.set(url, response);
      },
      async match(url) {
        return resources.get(url);
      },
    };
  let wrong = false,
    offline = false;
  const origin = "https://example.invalid";
  const network = async (input) => {
    const url = typeof input === "string" ? input : input.url;
    if (offline) throw Error("offline");
    const path = new URL(url).pathname;
    const res = new Response(
      path === "/pwa/offline"
        ? wrong
          ? "<html>Sign in</html>"
          : readFileSync("public/pwa/offline.html", "utf8")
        : new Uint8Array([1]),
      {
        headers: {
          "content-type": path === "/pwa/offline" ? "text/html" : "image/png",
        },
      },
    );
    Object.defineProperty(res, "url", { value: url });
    return res;
  };
  vm.runInNewContext(readFileSync("public/sw.js", "utf8"), {
    URL,
    Response,
    fetch: network,
    caches: { open: async () => cache, keys: async () => [] },
    self: {
      location: { origin },
      addEventListener: (n, cb) => (events[n] = cb),
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    },
  });
  const install = () => {
    let done;
    events.install({ waitUntil: (p) => (done = p) });
    return done;
  };
  wrong = true;
  await assert.rejects(install(), /Offline shell/);
  assert.equal(resources.size, 0);
  wrong = false;
  await install();
  assert.equal(resources.size, 6);
  assert.ok(resources.has(origin + "/pwa/offline"));
  assert.equal(resources.has(origin + "/pwa/offline.html"), false);
  const request = (path, mode = "navigate", method = "GET") => {
    let response;
    events.fetch({
      request: { url: origin + path, mode, method },
      respondWith: (r) => (response = r),
    });
    return response;
  };
  for (const path of [
    "/api/workspace",
    "/api/media?key=live%2FHC0001%2Fsecret",
    "/api/gps",
    "/assets/rental-agreement.pdf",
    "/callback",
    "/signin-with-chatgpt",
    "/mobile/open",
    "/pwa/icon-192.png?data=private",
  ]) {
    assert.equal(request(path), undefined);
  }
  assert.equal(request("/api/workspace", "cors", "POST"), undefined);
  offline = true;
  const res = await request("/?space=live");
  assert.match(await res.text(), /You’re offline/);
  assert.ok(
    [...resources.keys()].every((k) => new URL(k).pathname.startsWith("/pwa/")),
  );
});
test("shareable customer invoice matches the stored bill and excludes security identifiers", () => {
  const s = completedTrip(),
    b = s.bookings.find((b) => b.id === "HC0001");
  const out = invoiceText(
    invoiceData(b, carOf(s, b), customerOf(s, b), "live"),
  );
  for (const n of [
    "HC0001",
    "365 km",
    "65 km × ₹16",
    "₹1,040",
    "₹5,539",
    "₹4,539",
  ])
    assert.ok(out.includes(n), n);
  assert.ok(!out.includes(b.custody.bike));
  assert.ok(!out.includes("Cheque"));
});
test("mobile media supports seeking without reading outside a file", () => {
  assert.deepEqual(mediaRange("bytes=0-1", 1000), { offset: 0, length: 2 });
  assert.deepEqual(mediaRange("bytes=-10", 1000), { offset: 990, length: 10 });
  assert.deepEqual(mediaRange("bytes=250-", 1000), {
    offset: 250,
    length: 750,
  });
  for (const invalid of [
    "bytes=1000-",
    "bytes=4-1",
    "bytes=0-1,3-5",
    "bytes=-0",
  ])
    assert.equal(mediaRange(invalid, 1000), false);
});

test("advance photos stay with the right split transaction and retry skips completed uploads and the reservation", async () => {
  const { proofJobs, documentJobs, saveAndUpload } =
    await import("../lib/upload-batch.mjs");
  const pending = { current: null };
  const lines = [
    { amount: 0, method: "Cash" },
    { amount: 2000, method: "Cash", files: [{ name: "receipt.jpg" }] },
    { amount: 3000, method: "UPI", files: [{ name: "upi.png" }] },
  ];
  const done = [];
  let commits = 0,
    network = true;
  const save = async () => {
    commits++;
    return {
      id: "HC0001",
      customerId: "test-customer",
      advanceIds: ["cash1", "upi1"],
    };
  };
  const build = (res) => [
    ...documentJobs([{ name: "id.pdf" }], res.customerId),
    ...proofJobs(lines, res.id, res.advanceIds),
  ];
  const upload = async (job) => {
    if (job.paymentId === "upi1" && network) {
      network = false;
      throw Error("Offline");
    }
    done.push([job.booking, job.paymentId, job.file.name]);
  };
  await assert.rejects(
    saveAndUpload(pending, save, build, upload, () => {}),
    /HC0001 saved.*1 file.*Offline/,
  );
  const result = await saveAndUpload(pending, save, build, upload, () => {});
  assert.equal(result.id, "HC0001");
  assert.equal(commits, 1);
  assert.deepEqual(done, [
    ["test-customer", undefined, "id.pdf"],
    ["HC0001", "cash1", "receipt.jpg"],
    ["HC0001", "upi1", "upi.png"],
  ]);
});
