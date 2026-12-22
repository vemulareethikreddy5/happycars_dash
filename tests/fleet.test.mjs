import { registerCars, completedTrip } from "./support.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, readdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { readState, commitCommand } from "../lib/storage.mjs";
import {
  bill,
  DAY,
  HOUR,
  ITEMS,
  dateKey,
  carStatus,
  price,
  metrics,
  rangeFor,
} from "../lib/fleet.mjs";

function connection(file) {
  const sqlite = new DatabaseSync(file);
  function prepare(sql) {
    let args = [];
    const q = {
      bind(...v) {
        args = v;
        return this;
      },
      rows() {
        const statement = sqlite.prepare(sql);
        if (sql.includes("?1")) {
          const named = Object.fromEntries(
            args.map((x, i) => [String(i + 1), x]),
          );
          return statement.all(named);
        }
        return statement.all(...args);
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
  }
  return {
    sqlite,
    prepare,
    async batch(queries) {
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const result = queries.map((q) => ({ results: q.rows() }));
        sqlite.exec("COMMIT");
        return result;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
}
function harness() {
  const dir = mkdtempSync(join(tmpdir(), "happy-cars-qa-")),
    file = join(dir, "desk.sqlite"),
    mobile = connection(file),
    desktop = connection(file);
  for (const m of readdirSync("drizzle")
    .filter((n) => n.endsWith(".sql"))
    .sort())
    mobile.sqlite.exec(readFileSync(join("drizzle", m), "utf8"));
  const user = {
    role: "Owner",
    name: "Test operator",
    email: "owner@example.invalid",
  };
  const post = (
    op,
    p,
    space = "live",
    token = crypto.randomUUID(),
    db = mobile,
  ) => commitCommand(db, space, op, p, user, token);
  return {
    mobile,
    desktop,
    user,
    post,
    close() {
      mobile.sqlite.close();
      desktop.sqlite.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
test("only Live can be initialized and existing rows keep their identity", async () => {
  const h = harness();
  try {
    await assert.rejects(readState(h.mobile, "demo"), /Unknown workspace/);
    const first = await readState(h.desktop, "live");
    assert.ok(first.state.cars.length >= 12);
    assert.ok(first.state.cars.every((c) => !c.plate && c.odo === 0 && c.rates.every((r) => !r.active)));
    for (const [kind, data] of Object.entries(first.state)) {
      if (!["settings", "cars"].includes(kind)) assert.deepEqual(data, []);
    }
    await h.post("customer", { name: "QA" });
    const live = await readState(h.mobile, "live");
    await assert.rejects(h.post("customer", { name: "Blocked" }, "demo"), /Invalid operation/);
    assert.deepEqual(await readState(h.desktop, "live"), live);
    assert.equal(h.mobile.sqlite.prepare("SELECT COUNT(*) AS n FROM fleet_spaces").get().n, 1);
  } finally { h.close(); }
});

const plus = (t, hours) => new Date(t + HOUR * hours).toISOString();
test("mobile-to-desktop live reservation, evidence, return, invoice and custody", async () => {
  const h = harness();
  try {
    let { state: s } = await readState(h.mobile, "live");
    const car = s.cars.find((c) => c.id === "innova");
    const start = plus(Date.now(), 0),
      end = new Date(Date.parse(start) + DAY).toISOString();
    const newCustomer = {
      name: "Test renter",
      dl: "TEST-LICENCE",
      expiry: dateKey(Date.now() + 45 * DAY),
      checked: true,
    };
    const order = {
      carId: "innova",
      rateId: "r24",
      newCustomer,
      start,
      end,
      advance: 1000,
      deposit: 20000,
      method: "UPI",
    };
    await assert.rejects(h.post("reserve", order, "live"), /approved rate/);
    await h.post(
      "car",
      { ...car, carId: car.id, plate: "TEST-INNOVA", odo: 12000 },
      "live",
    );
    await h.post(
      "rate",
      { ...car.rates[0], carId: car.id, rateId: "r24", activate: true },
      "live",
    );
    const token = crypto.randomUUID();
    let r = await h.post("reserve", order, "live", token);
    assert.equal(r.result.id, "HC0001");
    r = await h.post("reserve", order, "live", token);
    assert.equal(r.state.bookings.length, 1);
    const b = r.state.bookings[0];
    assert.equal(b.status, "Reserved");
    assert.equal(bill(b).deposit, 20000);
    await h.post(
      "rate",
      {
        ...car.rates[0],
        base: 9999,
        carId: car.id,
        rateId: "r24",
        activate: true,
      },
      "live",
    );
    await h.post(
      "media",
      {
        bookingId: b.id,
        key: "live/HC0001/test-file",
        kind: "Pickup evidence",
        name: "inspection.jpg",
        mime: "image/jpeg",
        size: 1024,
      },
      "live",
    );
    const handover = {
      bookingId: b.id,
      checked: true,
      bikeYear: 2022,
      bike: "TEST-BIKE",
      parking: "Madhapur · Bay 2",
      items: ITEMS,
      odo: 12000,
      fuel: "Full",
      agreement: "Signed paper HC0001",
      ack: "Test renter",
    };
    await assert.rejects(
      h.post(
        "handover",
        { ...handover, customItems: ["Camera", "camera"] },
        "live",
      ),
      /unique description/,
    );
    await h.post("handover", handover, "live");
    let check = await readState(h.desktop, "live");
    assert.equal(
      carStatus(
        check.state,
        check.state.cars.find((c) => c.id === "innova"),
      ),
      "On trip",
    );
    await assert.rejects(
      h.post(
        "return",
        { bookingId: b.id, odo: 11999, fuel: "Full", ack: "Test renter" },
        "live",
      ),
      /odometer/,
    );
    await h.post(
      "return",
      {
        bookingId: b.id,
        odo: 12365,
        fuel: "Full",
        ack: "Test renter",
        charges: {},
        disposition: "Available",
      },
      "live",
    );
    await h.post(
      "release",
      { bookingId: b.id, items: ITEMS, to: "Test renter" },
      "live",
    );
    check = await readState(h.desktop, "live");
    const saved = check.state.bookings[0],
      q = bill(saved);
    assert.deepEqual(
      [q.distance, q.excess, q.excessFee, q.total, q.paid, q.due, q.deposit],
      [365, 65, 1040, 5539, 1000, 4539, 20000],
    );
    assert.equal(saved.media.length, 1);
    assert.ok(
      saved.custody.items.every((x) => x.releasedAt && x.to === "Test renter"),
    );
    assert.equal(
      carStatus(
        check.state,
        check.state.cars.find((c) => c.id === "innova"),
      ),
      "Available",
    );
    let m = metrics(check.state, rangeFor("Today", {}, Date.now()));
    assert.equal(m.collection, 1000);
    await h.post(
      "refund",
      { bookingId: b.id, amount: 20000, method: "UPI" },
      "live",
    );
    assert.equal(
      bill((await readState(h.desktop, "live")).state.bookings[0]).deposit,
      0,
    );
  } finally {
    h.close();
  }
});
test("concurrent reservations, independent Fortuners and overlapping extensions", async () => {
  const h = harness();
  try {
    await registerCars((await readState(h.mobile, "live")).state, h.post, "fortuner-black", "fortuner-white", "virtus");
    const base = Date.now() + 6 * DAY,
      start = plus(base, 0),
      end = plus(base, 24);
    const p = {
      newCustomer: { name: "QA one" },
      carId: "fortuner-black",
      rateId: "r24",
      start,
      end,
    };
    const result = await Promise.allSettled([
      h.post("reserve", p),
      h.post(
        "reserve",
        { ...p, newCustomer: { name: "QA two" } },
        "live",
        crypto.randomUUID(),
        h.desktop,
      ),
    ]);
    assert.equal(result.filter((r) => r.status === "fulfilled").length, 2);
    const b = result[0].value.result.id;
    assert.notEqual(b, result[1].value.result.id);
    await h.post("reserve", { ...p, carId: "fortuner-white" });
    const next = await h.post("reserve", {
      ...p,
      start: plus(base, 24),
      end: plus(base, 48),
    });
    await h.post("extend", { bookingId: b, end: plus(base, 30) });
    await h.post("block", {
      carId: "virtus",
      start,
      end,
      type: "Cleaning",
      note: "Detailing",
    });
    await assert.rejects(
      h.post("reserve", { ...p, carId: "virtus" }),
      /Cleaning/,
    );
  } finally {
    h.close();
  }
});
test("returned trip and optional offer use the configured allowance", async () => {
  const h = harness();
  try {
    const b = completedTrip().bookings[0];
    assert.equal(bill(b).total, 5539);
    assert.equal(bill(b).due, 4539);
    assert.equal(b.custody.items.length, ITEMS.length);
    assert.ok(b.custody.items.every((i) => i.releasedAt));
    const q = price(
      b.rate,
      b.start,
      new Date(Date.parse(b.start) + 8 * DAY).toISOString(),
      { active: true, freeKm: false },
    );
    assert.equal(q.free, 1);
    assert.equal(q.km, 2100);
    assert.equal(q.total, 4499 * 7);
  } finally {
    h.close();
  }
});

test("negotiated packages, flexible advances, split receipts, selective custody and dashboard fuel range", async () => {
  const h = harness();
  try {
    const freshCar = (
      await h.post("car", { name: "QA pricing car", plate: "TEST P1" })
    ).result.id;
    await h.post("rate", {
      carId: freshCar,
      label: "24 hours",
      hours: 24,
      activate: true,
      base: 5500,
      km: 300,
      extra: 18,
    });
    const rateId = (await readState(h.desktop, "live")).state.cars.find(
      (c) => c.id === freshCar,
    ).rates[0].id;
    const now = Date.now(),
      slot = {
        start: plus(now, 0),
        end: plus(now, 24),
        carId: freshCar,
        rateId,
        newCustomer: { name: "QA one" },
        customRate: { base: 5000, km: 375, extra: 23.5 },
        gear: { Tents: 8500, Chairs: 7500, Speakers: 9000 },
        advance: 0,
        deposit: 0,
        discount: 0,
      };
    const readBooking = async (id) =>
      (await readState(h.desktop, "live")).state.bookings.find(
        (b) => b.id === id,
      );
    const {
      result: { id },
    } = await h.post("reserve", slot);
    let b = await readBooking(id);
    assert.equal(bill(b).due, 5000);
    assert.equal(b.rate.km, 375);
    assert.equal(b.rate.extra, 23.5);
    assert.equal(b.gear.Tents, 8500);
    const token = crypto.randomUUID(),
      parts = {
        bookingId: id,
        lines: [
          { method: "Cash", amount: 2000 },
          { method: "UPI", amount: 3000 },
        ],
      };
    await assert.rejects(
      h.post("payment", {
        ...parts,
        lines: [parts.lines[0], { method: "bad", amount: 5 }],
      }),
      /method/,
    );
    await h.post("payment", parts, "live", token);
    await h.post("payment", parts, "live", token);
    b = await readBooking(id);
    assert.equal(bill(b).due, 0);
    assert.deepEqual(
      b.payments.map(({ method, amount }) => ({ method, amount })),
      parts.lines,
    );
    const car = (await readState(h.desktop, "live")).state.cars.find(
      (c) => c.id === slot.carId,
    );
    await h.post("car", {
      ...car,
      carId: car.id,
      defaultExtra: 34,
      applyExtra: true,
    });
    assert.equal((await readBooking(id)).rate.extra, 23.5);
    const large = await h.post("reserve", {
      ...slot,
      customRate: null,
      advanceLines: [
        { method: "UPI", amount: 9000 },
        { method: "Cash", amount: 3000 },
      ],
      deposit: 1200000010,
      discount: 1200000020,
    });
    const credited = await readBooking(large.result.id);
    assert.equal(credited.rate.extra, 34);
    assert.equal(credited.discount, 1200000020);
    assert.equal(bill(credited).due, -12000);
    assert.equal(bill(credited).deposit, 1200000010);
    await h.post("rentalRefund", { bookingId: credited.id, amount: 12000 });
    const hand = {
      bookingId: id,
      odo: car.odo,
      fuelRangeKm: 0,
      agreement: "Paper ref",
      ack: "QA customer",
      checked: false,
      items: ["Blank cheque"],
    };
    await h.post("handover", hand);
    b = await readBooking(id);
    assert.equal(b.handover.fuelRangeKm, 0);
    assert.equal(b.handover.licenceChecked, false);
    assert.deepEqual(
      b.custody.items.map((i) => i.label),
      ["Blank cheque"],
    );
    await h.post("return", {
      bookingId: id,
      odo: car.odo + 376,
      fuelRangeKm: 189,
      ack: "QA customer",
    });
    b = await readBooking(id);
    assert.equal(b.returned.fuelRangeKm, 189);
    assert.equal(bill(b).due, 23.5);
    await h.post("handover", {
      ...hand,
      items: [],
      odo: car.odo + 376,
      bookingId: credited.id,
    });
    assert.deepEqual((await readBooking(credited.id)).custody.items, []);
  } finally {
    h.close();
  }
});

test("flexible reservation, handover, repricing, late corrections and owner review across two clients", async () => {
  const h = harness();
  try {
    await registerCars((await readState(h.mobile, "live")).state, h.post, "innova");
    const now = Date.now();
    const base = {
      carId: "innova",
      rateId: "r24",
      newCustomer: { name: "Desk test", checked: true },
      start: plus(now, 0),
      end: plus(now, 24),
      customGear: "Cooler",
      gear: { Chairs: 34000 },
      deposit: 0,
      discount: 0,
      discountReason: "Original quote",
      advanceLines: [
        { method: "Cash", amount: 0 },
        { method: "UPI", amount: 900 },
        { method: "Cash", amount: 100 },
      ],
    };
    const r = await h.post("reserve", base),
      bookingId = r.result.id;
    const booking = (s) => s.bookings.find((b) => b.id === bookingId);
    const desktop = async () => (await readState(h.desktop, "live")).state;
    const b = booking(await desktop());
    assert.equal(b.customGear, "Cooler");
    assert.equal(b.gear.Chairs, 34000);
    assert.equal(bill(b).deposit, 0);
    assert.equal(bill(b).paid, 1000);
    assert.deepEqual(
      b.payments.map((p) => p.id),
      r.result.advanceIds,
    );
    assert.equal(r.state.customers.find((c) => c.id === b.customerId).dl, "");
    await h.post("reserve", {
      ...base,
      start: plus(now, 30),
      end: plus(now, 44),
    });
    await h.post("extend", {
      bookingId,
      end: plus(now, 48),
      pricing: { base: 4000, discount: 100, discountReason: "Extension" },
    });
    let current = booking(await desktop());
    assert.equal(bill(current).total, 7900);
    assert.equal(current.discountReason, "Extension");
    const odo = r.state.cars.find((c) => c.id === "innova").odo;
    await h.post("handover", {
      bookingId,
      checked: true,
      items: ["Vehicle"],
      customItems: ["Gold ring", "Camera", "Laptop"],
      reference1: "0000000001",
      reference2: "0000000002",
      odo,
      fuelRangeKm: 360,
      ack: "Renter",
    });
    current = booking(await desktop());
    assert.equal(current.handover.agreement, "");
    assert.equal(current.handover.reference2, "0000000002");
    assert.equal(current.custody.bike, "");
    assert.deepEqual(
      current.custody.items.map((i) => i.label),
      ["Vehicle", "Gold ring", "Camera", "Laptop"],
    );
    await h.post("return", {
      bookingId,
      odo: odo + 665,
      fuelRangeKm: 120,
      ack: "Renter",
      pricing: { base: 4100, discount: 240, discountReason: "Return" },
    });
    await h.post("release", {
      bookingId,
      items: ["Gold ring", "Camera"],
      to: "Renter",
    });
    current = booking(await desktop());
    assert.equal(bill(current).total, 9000);
    assert.equal(current.custody.items.filter((i) => i.releasedAt).length, 2);
    const changes = {
      "handover.agreement": "A4-22",
      "rate.base": 4000,
      discount: 500,
      discountReason: "Correction",
      "payments.1.amount": 200,
      customGear: "Cooler and light",
      "custody.items.2.to": "Corrected recipient",
    };
    const before = {
      "handover.agreement": "",
      "rate.base": 4100,
      discount: 240,
      discountReason: "Return",
      "payments.1.amount": 100,
      customGear: "Cooler",
      "custody.items.2.to": "Renter",
    };
    const token = crypto.randomUUID();
    const payload = {
      bookingId,
      changes,
      before,
      customItems: ["Bag"],
      reason: "Receipt reconciled",
    };
    const staff = {
      role: "Owner",
      name: "Review desk",
      email: "qa@example.invalid",
    };
    for (let i = 0; i < 2; i++)
      await commitCommand(h.mobile, "live", "correct", payload, staff, token);
    const s = await desktop();
    current = booking(s);
    assert.equal(current.handover.agreement, "A4-22");
    assert.equal(current.status, "Completed");
    assert.equal(bill(current).due, 7440);
    assert.equal(current.custody.items.at(-1).label, "Bag");
    const edited = s.edits.filter(
      (e) => e.bookingId === bookingId && e.action === "Booking corrected",
    );
    assert.equal(edited.length, 1);
    assert.equal(edited[0].readAt, null);
    assert.deepEqual(
      edited[0].changes.find((x) => x.path === "discount"),
      { path: "discount", before: 240, after: 500 },
    );
    assert.equal(edited[0].by, staff.name);
    await assert.rejects(
      h.post("correct", payload),
      /changed on another device/,
    );
    await assert.rejects(
      h.post("correct", { bookingId, changes: { id: "HC0001" } }),
      /unavailable/,
    );
    await assert.rejects(
      h.post("correct", {
        bookingId,
        changes: { "returned.odo": odo - 1 },
        before: { "returned.odo": odo + 665 },
      }),
      /cannot be lower/,
    );
    await assert.rejects(
      commitCommand(
        h.mobile,
        "live",
        "readEdit",
        { id: edited[0].id },
        { ...staff, role: "Booking desk" },
        crypto.randomUUID(),
      ),
      /role/,
    );
    await h.post("readEdit", { id: edited[0].id });
    const seen = (await desktop()).edits.find((e) => e.id === edited[0].id);
    assert.equal(seen.readBy, h.user.name);
    assert.deepEqual(seen.changes, edited[0].changes);
    assert.deepEqual((await readState(h.mobile, "live")).state.edits, (await desktop()).edits);
  } finally {
    h.close();
  }
});
