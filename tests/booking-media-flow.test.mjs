import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readState, commitCommand } from "../lib/storage.mjs";
import { can } from "../lib/commands.mjs";
import { writeEvidence, mediaRange } from "../lib/evidence.mjs";
import { evidenceType, fileProblem } from "../lib/media-types.mjs";
import { bookingReport } from "../lib/booking-report.mjs";
import { renderBookingPDF } from "../lib/full-pdf.mjs";
import {
  saveAndUpload,
  documentJobs,
  proofJobs,
} from "../lib/upload-batch.mjs";
import { runConfirmed, pendingRequest } from "../lib/client-requests.mjs";
import { DAY, ITEMS, bill } from "../lib/fleet.mjs";

function memoryDb() {
  const dir = mkdtempSync(join(tmpdir(), "happy-cars-media-"));
  const sqlite = new DatabaseSync(join(dir, "desk.sqlite"));
  for (const f of readdirSync("drizzle")
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    sqlite.exec(readFileSync(join("drizzle", f), "utf8"));
  }
  const prepare = (sql) => {
    let args = [];
    const q = {
      bind(...v) {
        args = v;
        return q;
      },
      rows() {
        const s = sqlite.prepare(sql);
        if (sql.includes("?1")) {
          return s.all(Object.fromEntries(args.map((x, i) => [String(i + 1), x])));
        }
        return s.all(...args);
      },
      async first() {
        return q.rows()[0] || null;
      },
      async run() {
        return { results: q.rows() };
      },
      async all() {
        return { results: q.rows() };
      },
    };
    return q;
  };
  return {
    prepare,
    async batch(queries) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const results = queries.map((q) => ({ results: q.rows() }));
        sqlite.exec("COMMIT");
        return results;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
    close() {
      sqlite.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function memoryBucket() {
  const objects = new Map();
  return {
    async head(key) {
      const item = objects.get(key);
      return item
        ? {
            size: item.bytes.byteLength,
            customMetadata: item.customMetadata,
            httpMetadata: item.httpMetadata,
          }
        : null;
    },
    async put(key, body, options = {}) {
      if (options.onlyIf?.etagDoesNotMatch === "*" && objects.has(key)) {
        return null;
      }
      const bytes = new Uint8Array(await new Response(body).arrayBuffer());
      objects.set(key, {
        bytes,
        customMetadata: options.customMetadata || {},
        httpMetadata: options.httpMetadata || {},
      });
      return { key };
    },
    async get(key, options = {}) {
      const item = objects.get(key);
      if (!item) return null;
      const slice = options.range
        ? item.bytes.subarray(
            options.range.offset,
            options.range.offset + options.range.length,
          )
        : item.bytes;
      return { body: new Blob([slice]).stream(), bytes: slice };
    },
    async delete(key) {
      objects.delete(key);
    },
  };
}

test("normalizes mobile image/jpg MIME type", () => {
  assert.equal(evidenceType({ type: "image/jpg", name: "photo.jpg" }), "image/jpeg");
  assert.equal(fileProblem({ type: "image/jpg", size: 1024, name: "photo.jpg" }, true), "");
});

test("full booking flow with sample images, PDF, payment proofs, mobile range reads, and PDF export", async () => {
  const db = memoryDb();
  const store = memoryBucket();
  const owner = { role: "Owner", name: "Madhapur Owner", email: "owner@happycars.in" };

  try {
    // 1. Register vehicle & activate rate
    const initial = await readState(db, "live");
    const innova = initial.state.cars.find((c) => c.id === "innova");
    await commitCommand(
      db,
      "live",
      "car",
      { ...innova, carId: innova.id, plate: "TS09HC1234", odo: 25000 },
      owner,
      crypto.randomUUID(),
    );
    await commitCommand(
      db,
      "live",
      "rate",
      { ...innova.rates[0], carId: innova.id, rateId: "r24", activate: true },
      owner,
      crypto.randomUUID(),
    );

    // 2. Create customer & reserve booking with split advance
    const start = new Date().toISOString();
    const end = new Date(Date.now() + DAY).toISOString();
    const reserveRes = await commitCommand(
      db,
      "live",
      "reserve",
      {
        carId: innova.id,
        rateId: "r24",
        start,
        end,
        newCustomer: { name: "Ramesh Kumar", phone: "9876543210", checked: true },
        advanceLines: [
          { method: "UPI", amount: 1500 },
          { method: "Cash", amount: 500 },
        ],
        deposit: 10000,
      },
      owner,
      crypto.randomUUID(),
    );

    const bookingId = reserveRes.result.id;
    const customerId = reserveRes.result.customerId;
    assert.equal(bookingId, "HC0001");

    // 3. Upload sample files (JPG, WebP, PDF) via saveAndUpload with simulated transient failure & retry
    const jpgBytes = readFileSync("public/assets/innova.jpg");
    const webpBytes = readFileSync("public/assets/fortuner.webp");
    const pdfBytes = readFileSync("public/assets/rental-agreement.pdf");

    const sampleFiles = [
      {
        booking: customerId,
        kind: "Customer document",
        file: new File([jpgBytes], "dl-front.jpg", { type: "image/jpg" }),
      },
      {
        booking: bookingId,
        kind: "Payment screenshot",
        paymentId: reserveRes.result.advanceIds[0],
        file: new File([webpBytes], "upi-proof.webp", { type: "image/webp" }),
      },
      {
        booking: bookingId,
        kind: "Pickup fuel range",
        file: new File([jpgBytes], "fuel-gauge.jpg", { type: "image/jpeg" }),
      },
      {
        booking: bookingId,
        kind: "Signed agreement",
        file: new File([pdfBytes], "signed-a4.pdf", { type: "application/pdf" }),
      },
    ];

    const pending = { current: null };
    let failOnce = true;
    const uploadJob = async (job) => {
      if (job.kind === "Pickup fuel range" && failOnce) {
        failOnce = false;
        throw new Error("Mobile connection dropped");
      }
      await writeEvidence(db, store, owner, {
        space: "live",
        booking: job.booking,
        kind: job.kind,
        paymentId: job.paymentId || "",
        file: job.file,
        token: crypto.randomUUID(),
      });
    };

    await assert.rejects(
      saveAndUpload(pending, async () => reserveRes.result, () => [...sampleFiles], uploadJob, () => {}),
      /HC0001 saved.*2 file\(s\) remaining/,
    );
    // Retry finishes only remaining files without re-saving reservation
    await saveAndUpload(pending, async () => { throw new Error("Should not re-save"); }, () => [], uploadJob, () => {});

    // 4. Verify stored media & mobile HTTP Range reads
    const snap = await readState(db, "live");
    const booking = snap.state.bookings.find((b) => b.id === bookingId);
    const customer = snap.state.customers.find((c) => c.id === customerId);
    assert.equal(customer.media.length, 1);
    assert.equal(booking.media.length, 3);

    for (const m of [...customer.media, ...booking.media]) {
      const full = await store.get(m.id);
      assert.ok(full);
      const range = mediaRange("bytes=0-63", m.size);
      const partial = await store.get(m.id, { range });
      assert.equal(partial.bytes.byteLength, 64);
    }

    // 5. Handover, Return, Release, and Full PDF Export with embedded sample files
    await commitCommand(
      db,
      "live",
      "handover",
      {
        bookingId,
        checked: true,
        items: ITEMS,
        odo: 25000,
        fuelRangeKm: 400,
        ack: "Ramesh Kumar",
      },
      owner,
      crypto.randomUUID(),
    );
    await commitCommand(
      db,
      "live",
      "return",
      {
        bookingId,
        odo: 25320,
        fuelRangeKm: 120,
        ack: "Ramesh Kumar",
        disposition: "Available",
      },
      owner,
      crypto.randomUUID(),
    );
    await commitCommand(
      db,
      "live",
      "release",
      { bookingId, items: ITEMS, to: "Ramesh Kumar" },
      owner,
      crypto.randomUUID(),
    );

    const finalSnap = await readState(db, "live");
    const finalBooking = finalSnap.state.bookings.find((b) => b.id === bookingId);
    assert.equal(bill(finalBooking).distance, 320);

    const report = bookingReport(finalSnap.state, finalBooking, "live");
    const pdfOut = await renderBookingPDF(report, undefined, async (m) => {
      const obj = await store.get(m.id);
      return obj.bytes;
    });
    assert.ok(pdfOut.bytes.byteLength > 10000);
    assert.ok(pdfOut.pages >= 3);
  } finally {
    db.close();
  }
});

test("expired licence expiry date is permitted when checked", async () => {
  const db = memoryDb();
  const owner = { role: "Owner", name: "Madhapur Owner", email: "owner@happycars.in" };
  try {
    const initial = await readState(db, "live");
    const innova = initial.state.cars.find((c) => c.id === "innova");
    await commitCommand(
      db,
      "live",
      "car",
      { ...innova, carId: innova.id, plate: "TS09HC9999", odo: 10000 },
      owner,
      crypto.randomUUID(),
    );
    await commitCommand(
      db,
      "live",
      "rate",
      { ...innova.rates[0], carId: innova.id, rateId: "r24", activate: true },
      owner,
      crypto.randomUUID(),
    );
    const res = await commitCommand(
      db,
      "live",
      "reserve",
      {
        carId: innova.id,
        rateId: "r24",
        start: new Date().toISOString(),
        end: new Date(Date.now() + DAY).toISOString(),
        newCustomer: {
          name: "Expired DL Renter",
          expiry: "2020-01-01",
          checked: true,
        },
      },
      owner,
      crypto.randomUUID(),
    );
    await commitCommand(
      db,
      "live",
      "handover",
      {
        bookingId: res.result.id,
        checked: true,
        items: [],
        odo: 10000,
        fuelRangeKm: 300,
        ack: "Expired DL Renter",
      },
      owner,
      crypto.randomUUID(),
    );
    const snap = await readState(db, "live");
    const b = snap.state.bookings.find((x) => x.id === res.result.id);
    assert.equal(b.status, "Ongoing");
  } finally {
    db.close();
  }
});

test("handover and return are available to all roles except Accounts", () => {
  for (const role of ["Owner", "Booking desk", "Handover"]) {
    assert.equal(can(role, "handover"), true, role);
    assert.equal(can(role, "return"), true, role);
  }
  assert.equal(can("Accounts", "handover"), false);
  assert.equal(can("Accounts", "return"), false);
});

test("allows past return dates with older odometer and multiple bookings on the same vehicle", async () => {
  const db = memoryDb();
  const owner = { role: "Owner", name: "Madhapur Owner", email: "owner@happycars.in" };
  try {
    const initial = await readState(db, "live");
    const innova = initial.state.cars.find((c) => c.id === "innova");
    await commitCommand(
      db,
      "live",
      "car",
      { ...innova, carId: innova.id, plate: "TS09HC7777", odo: 30000 },
      owner,
      crypto.randomUUID(),
    );
    await commitCommand(
      db,
      "live",
      "rate",
      { ...innova.rates[0], carId: innova.id, rateId: "r24", activate: true },
      owner,
      crypto.randomUUID(),
    );

    const pastStart = new Date(Date.now() - 5 * DAY).toISOString();
    const pastEnd = new Date(Date.now() - 3 * DAY).toISOString();
    const pastRes = await commitCommand(
      db,
      "live",
      "reserve",
      {
        carId: innova.id,
        rateId: "r24",
        start: pastStart,
        end: pastEnd,
        newCustomer: { name: "Past Renter" },
        advance: 1500,
      },
      owner,
      crypto.randomUUID(),
    );
    await commitCommand(
      db,
      "live",
      "handover",
      {
        bookingId: pastRes.result.id,
        items: [],
        odo: 20000,
        fuelRangeKm: 300,
        ack: "Past Renter",
      },
      owner,
      crypto.randomUUID(),
    );

    // Concurrent booking + handover on the same vehicle while pastRes is Ongoing
    const activeRes = await commitCommand(
      db,
      "live",
      "reserve",
      {
        carId: innova.id,
        rateId: "r24",
        start: new Date(Date.now() - DAY).toISOString(),
        end: new Date(Date.now() + DAY).toISOString(),
        newCustomer: { name: "Current Renter" },
      },
      owner,
      crypto.randomUUID(),
    );
    await commitCommand(
      db,
      "live",
      "handover",
      {
        bookingId: activeRes.result.id,
        items: [],
        odo: 30000,
        fuelRangeKm: 350,
        ack: "Current Renter",
      },
      owner,
      crypto.randomUUID(),
    );

    await commitCommand(
      db,
      "live",
      "return",
      {
        bookingId: pastRes.result.id,
        odo: 20250,
        fuelRangeKm: 180,
        ack: "Past Renter",
      },
      owner,
      crypto.randomUUID(),
    );

    const snap = await readState(db, "live");
    const car = snap.state.cars.find((c) => c.id === innova.id);
    assert.equal(car.odo, 30000);
    assert.equal(
      snap.state.bookings.find((b) => b.id === pastRes.result.id).status,
      "Completed",
    );
    assert.equal(
      snap.state.bookings.find((b) => b.id === activeRes.result.id).status,
      "Ongoing",
    );
  } finally {
    db.close();
  }
});

test("definitive 413/4xx errors clear pending request so user is never stuck", async () => {
  const scope = "live/test@happycars.in";
  await assert.rejects(
    runConfirmed(scope, "media", { name: "huge.pdf" }, async () => {
      const err = new Error("File is too large for a single upload (max 4 MB).");
      err.definitive = true;
      throw err;
    }),
    /too large/,
  );
  assert.equal(await pendingRequest(scope), null);
});
