import { fileLimit, isVideo } from "./media-types.mjs";
import { editableFields, differences } from "./corrections.mjs";
import {
  ITEMS,
  GEAR,
  METHODS,
  CHARGES,
  find,
  settings,
  round,
  dateKey,
  integerDate,
  availableRates,
  groupName,
  carOf,
  customerOf,
  conflict,
  intervals,
  bill,
  ownerShare,
  hasTransaction,
} from "./fleet.mjs";

const grants = {
  "Booking desk": [
    "customer",
    "reserve",
    "extend",
    "cancel",
    "payment",
    "paymentProof",
    "deposit",
    "issue",
    "correct",
    "media",
  ],
  Handover: [
    "customer",
    "handover",
    "return",
    "release",
    "media",
    "issue",
    "correct",
    "block",
    "finishBlock",
    "ready",
    "resolveIssue",
  ],
  Accounts: [
    "payment",
    "paymentProof",
    "rentalRefund",
    "deposit",
    "refund",
    "applyDeposit",
    "expense",
    "payout",
    "release",
    "issue",
    "correct",
    "resolveIssue",
  ],
};
export const can = (role, op) =>
  role === "Owner" || Boolean(grants[role]?.includes(op));
export class FleetError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export function requireValue(value, message) {
  if (!value) throw new FleetError(message);
}
const str = (v, max = 600) =>
  String(v ?? "")
    .trim()
    .slice(0, max);
function needed(v, name, max) {
  const t = str(v, max);
  requireValue(t, "Enter " + name + ".");
  return t;
}
function number(v, name, min = 0, max = 1e9) {
  const n = Number(v ?? 0);
  requireValue(
    Number.isFinite(n) && n >= min && n <= max,
    "Enter a valid " + name + ".",
  );
  return round(n);
}
function whole(v, name, min = 0, max = 1e8) {
  const n = number(v, name, min, max);
  requireValue(Number.isInteger(n), name + " must be a whole number.");
  return n;
}
function option(v, values, label) {
  requireValue(values.includes(v), "Choose a valid " + label + ".");
  return v;
}
function date(v, label) {
  const t = Date.parse(v);
  requireValue(Number.isFinite(t), "Choose a valid " + label + ".");
  return new Date(t).toISOString();
}
const id = (prefix) => prefix + "-" + crypto.randomUUID();
function lookup(rows, key, label) {
  const item = find(rows, key);
  requireValue(item, label + " could not be found.");
  return item;
}
function customerRecord(s, p, u, at) {
  const name = needed(p.name, "customer name", 100),
    phone = str(p.phone, 24),
    dl = str(p.dl, 55),
    expiry = str(p.expiry, 10);
  if (phone)
    requireValue(
      /^[+\d\s()-]{7,24}$/.test(phone),
      "Enter a valid mobile number.",
    );
  if (expiry) date(expiry, "licence expiry");
  if (p.checked && expiry)
    requireValue(expiry >= dateKey(at), "The licence expiry date has passed.");
  const item = p.id
    ? lookup(s.customers, p.id, "Customer")
    : { id: id("customer") };
  Object.assign(item, {
    name,
    phone,
    address: str(p.address, 280),
    dl: p.dl == null ? item.dl || "" : dl,
    expiry: p.expiry == null ? item.expiry || "" : expiry,
    checked: !!p.checked,
    checkedAt: p.checked ? item.checkedAt || at : null,
    checkedBy: p.checked ? item.checkedBy || u.name : "",
  });
  if (p.id && p.documents) {
    requireValue(Array.isArray(p.documents), "Invalid document changes.");
    for (const doc of p.documents) {
      const m = lookup(item.media || [], doc.id, "Customer document");
      requireValue(
        doc.original === m.name && !!doc.wasArchived === !!m.archived,
        "This document changed. Reopen the customer to review it.",
      );
      m.name = needed(doc.name, "document name", 120);
      if (doc.archived || m.archived) m.archived = !!doc.archived;
    }
  }
  if (!p.id) s.customers.push(item);
  return item;
}
function assertSlot(s, c, start, end, except, now) {
  requireValue(
    integerDate(end) > integerDate(start),
    "Return time must follow pickup time.",
  );
  const clash = conflict(s, c.id, start, end, except, now, true);
  if (clash) {
    const affected = except && clash.id ? find(s.bookings, clash.id) : null;
    const alternatives = s.cars
      .filter(
        (x) =>
          x.id !== c.id &&
          !conflict(
            s,
            x.id,
            affected?.start || start,
            affected?.end || end,
            "",
            now,
          ),
      )
      .slice(0, 3)
      .map(groupName);
    throw new FleetError(
      "Schedule conflict with " +
        clash.label +
        ". " +
        (alternatives.length
          ? "Available alternatives: " + alternatives.join(", ") + "."
          : "No other cars are available for this slot."),
      409,
    );
  }
}
function gearFor(input) {
  return Object.fromEntries(
    GEAR.map((name) => [
      name,
      whole(input?.[name], name, 0, Number.MAX_SAFE_INTEGER),
    ]),
  );
}
function rentalLines(input, fallback, min = 0) {
  requireValue(
    Array.isArray(input) && input.length,
    "Enter a payment method and amount.",
  );
  return input.map((line) => ({
    method: option(
      line.method || fallback || "Cash",
      METHODS,
      "payment method",
    ),
    amount: number(
      line.amount,
      "payment amount",
      min,
      Number.MAX_SAFE_INTEGER / 100,
    ),
  }));
}
function inspectionFuel(p) {
  if (p.fuelRangeKm != null && p.fuelRangeKm !== "")
    return { fuelRangeKm: whole(p.fuelRangeKm, "fuel range in km") };
  return { fuel: needed(p.fuel, "fuel range in km", 30) };
}
const record = (b, at, u, event) => b.history.push({ at, by: u.name, event });
function execute(s, op, p, u, space, now) {
  if (!can(u.role, op))
    throw new FleetError("Your staff role cannot perform this action.", 403);
  const at = new Date(now).toISOString(),
    conf = settings(s);
  const booking = () => lookup(s.bookings, p.bookingId, "Booking");
  const car = () => lookup(s.cars, p.carId, "Vehicle");
  if (op === "correct")
    return correctBooking(s, booking(), p, u, at, now, space);
  if (op === "readEdit") {
    const edit = lookup(s.edits, p.id, "Change");
    edit.readAt ??= at;
    edit.readBy ??= u.name;
    return { id: edit.id };
  }
  if (op === "customer") return { id: customerRecord(s, p, u, at).id };
  if (op === "reserve") {
    const c = car(),
      start =
        p.pickupMode === "Instant"
          ? date(p.start || at, "pickup")
          : date(p.start, "pickup"),
      end = date(p.end, "return");
    requireValue(integerDate(end) > now, "Choose a return time in the future.");
    assertSlot(s, c, start, end, "", now);
    const rate = lookup(availableRates(c, space), p.rateId, "An approved rate");
    requireValue(
      c.plate,
      "Set this vehicle’s registration before reserving it.",
    );
    const cust = p.newCustomer
      ? customerRecord(s, p.newCustomer, u, at)
      : lookup(s.customers, p.customerId, "Customer");
    const discount = number(
        p.discount,
        "discount",
        0,
        Number.MAX_SAFE_INTEGER / 100,
      ),
      discountType = option(
        p.discountType || "Flat ₹",
        ["Flat ₹", "Percent"],
        "discount type",
      );

    const b = {
      id:
        "HC" +
        String(
          s.bookings.reduce(
            (m, x) => Math.max(m, Number(x.id.slice(2)) || 0),
            0,
          ) + 1,
        ).padStart(4, "0"),
      customerId: cust.id,
      carId: c.id,
      start,
      end,
      created: at,
      creator: u.name,
      pickupMode: option(
        p.pickupMode || "Scheduled",
        ["Scheduled", "Instant"],
        "pickup mode",
      ),
      rate: {
        ...rate,
        ...(p.customRate
          ? {
              base: number(p.customRate.base, "package price"),
              km: whole(p.customRate.km, "package kilometres"),
              extra: number(p.customRate.extra, "extra kilometre price"),
            }
          : {}),
      },
      flexibleDiscount: true,
      partner: { ...c.partner },
      offer: {
        ...conf.offer,
        active:
          !!conf.offer.active &&
          (!conf.offer.cars?.length || conf.offer.cars.includes(c.id)),
      },
      discount,
      discountType,
      discountReason: str(p.discountReason),
      customGear: str(p.customGear, 2000),
      delivery: option(
        p.delivery || "Service point",
        ["Service point", "Doorstep"],
        "delivery method",
      ),
      deliveryFee: number(p.deliveryFee, "delivery fee"),
      point: needed(p.point || "Madhapur", "pickup location", 180),
      destination: str(p.destination, 180),
      notes: str(p.notes),
      gear: gearFor(p.gear),
      status: "Reserved",
      handover: null,
      returned: null,
      custody: null,
      history: [],
      media: [],
      payments: [],
      deposits: [],
    };
    if (b.delivery === "Service point") b.deliveryFee = 0;
    const method = option(p.method || "Cash", METHODS, "payment method");
    const advances = rentalLines(
      p.advanceLines ?? [{ amount: p.advance, method }],
      method,
    );
    for (const line of advances.filter((line) => line.amount > 0))
      b.payments.push({
        id: id("pay"),
        at,
        by: u.name,
        ...line,
        note: "Advance",
      });
    const deposit = number(
      p.deposit,
      "refundable deposit",
      0,
      Number.MAX_SAFE_INTEGER / 100,
    );
    if (deposit)
      b.deposits.push({
        id: id("dep"),
        at,
        by: u.name,
        method,
        type: "Collected",
        amount: deposit,
        note: "Refundable security",
      });
    record(b, at, u, "Reserved");
    s.bookings.push(b);
    return {
      id: b.id,
      customerId: cust.id,
      advanceIds: b.payments.map((x) => x.id),
    };
  }
  if (op === "extend") {
    const b = booking();
    requireValue(
      ["Ongoing", "Reserved"].includes(b.status),
      "Only active trips and reservations can be extended.",
    );
    const end = date(p.end, "new return");
    requireValue(
      integerDate(end) > integerDate(b.end) && integerDate(end) > now,
      "Choose a later return time.",
    );
    assertSlot(s, carOf(s, b), b.start, end, b.id, now);
    record(b, at, u, "Extended from " + b.end + " to " + end);
    b.end = end;
    adjustPrice(b, p.pricing, p.previous);
    return { id: b.id };
  }
  if (op === "cancel") {
    const b = booking();
    requireValue(
      b.status === "Reserved",
      "Only a reservation can be cancelled.",
    );
    const why = needed(p.reason, "cancellation reason");
    b.status = "Cancelled";
    record(b, at, u, "Cancelled · " + why);
    return { id: b.id };
  }
  if (op === "handover") {
    const b = booking(),
      c = carOf(s, b),
      cust = customerOf(s, b);
    requireValue(
      b.status === "Reserved",
      "This booking is no longer reserved.",
    );
    requireValue(b.end > at, "Extend the return time before handover.");
    requireValue(
      !s.bookings.some(
        (x) => x.id !== b.id && x.carId === c.id && x.status === "Ongoing",
      ),
      "This vehicle is still on another trip.",
    );
    assertSlot(s, c, at, b.end, b.id, now);
    const expiry = str(p.expiry || cust.expiry, 10);
    if (p.checked && expiry)
      requireValue(
        expiry >= dateKey(now),
        "The licence expiry date has passed.",
      );
    const items = ITEMS.filter(
      (label) =>
        p.items?.includes(label) ||
        (label === "Vehicle" && p.items?.includes("Two-wheeler")),
    );
    items.push(...customItems(p.customItems));
    uniqueItems(items);
    const held = items.includes("Vehicle");
    const bike = held ? str(p.bike, 55).toUpperCase() : "";
    const location = held ? str(p.parking, 180) : "";
    checkHeldVehicle(s, b.id, bike);
    const agreement = str(p.agreement, 160);
    const odo = whole(p.odo, "outgoing odometer", c.odo),
      ack = needed(p.ack, "customer acknowledgement", 120);
    b.handover = {
      at,
      by: u.name,
      odo,
      ...inspectionFuel(p),
      accessories: str(p.accessories),
      damage: str(p.damage),
      ack,
      reference1: contact(p.reference1),
      reference2: contact(p.reference2),
      agreement,
    };
    b.handover.licenceChecked = !!p.checked;
    if (p.checked)
      Object.assign(cust, {
        checked: true,
        dl: str(p.dl || cust.dl, 55),
        expiry,
        checkedAt: at,
        checkedBy: u.name,
      });
    b.custody = {
      bike,
      year: null,
      location,
      items: items.map((label) => ({
        label,
        receivedAt: at,
        receivedBy: u.name,
      })),
    };
    c.odo = odo;
    b.status = "Ongoing";
    record(
      b,
      at,
      u,
      "Handover confirmed · " + items.length + " security items received",
    );
    return { id: b.id };
  }
  if (op === "return") {
    const b = booking(),
      c = carOf(s, b);
    requireValue(
      b.status === "Ongoing" && b.handover,
      "Only a checked-out car can be returned.",
    );
    const charges = Object.fromEntries(
      CHARGES.map((n) => [n, number(p.charges?.[n], n)]),
    );
    if (charges["Documented damage"])
      requireValue(
        str(p.damage) || b.media.some((m) => m.kind === "Return evidence"),
        "Document the damage and its charge.",
      );
    const disposition = option(
      p.disposition || "Available",
      ["Available", "Cleaning", "Maintenance"],
      "return status",
    );
    const returned = {
      at,
      by: u.name,
      odo: whole(p.odo, "return odometer", b.handover.odo),
      ...inspectionFuel(p),
      accessories: str(p.accessories),
      damage: str(p.damage),
      ack: needed(p.ack, "return acknowledgement", 120),
      charges,
      disposition,
    };
    adjustPrice(b, p.pricing, p.previous);
    b.returned = returned;
    b.status = "Completed";
    c.odo = returned.odo;
    c.state = disposition;
    record(b, at, u, "Returned and invoiced · " + disposition);
    return { id: b.id };
  }
  if (op === "release") {
    const b = booking();
    requireValue(
      b.status === "Completed" && b.custody,
      "Return the car before releasing physical security.",
    );
    const items = b.custody.items.filter(
      (x) => !x.voided && !x.releasedAt && p.items?.includes(x.label),
    );
    requireValue(items.length, "Select items still held.");
    const to = needed(p.to, "recipient name", 120);
    items.forEach((i) =>
      Object.assign(i, { releasedAt: at, releasedBy: u.name, to }),
    );
    record(
      b,
      at,
      u,
      "Released " + items.map((i) => i.label).join(", ") + " to " + to,
    );
    return { id: b.id };
  }
  if (
    ["payment", "rentalRefund", "deposit", "refund", "applyDeposit"].includes(
      op,
    )
  ) {
    const b = booking(),
      lines =
        op === "payment" ? rentalLines(p.lines ?? [p], p.method, 0.01) : null,
      amount = lines
        ? round(lines.reduce((sum, line) => sum + line.amount, 0))
        : number(p.amount, "amount", 0.01, Number.MAX_SAFE_INTEGER / 100),
      method = option(p.method || "Cash", METHODS, "payment method"),
      q = bill(b);
    const entry = {
      id: id("txn"),
      at,
      by: u.name,
      amount,
      method,
      note: str(p.note, 200),
    };
    if (op === "payment") {
      requireValue(
        b.status !== "Cancelled" && amount <= q.due,
        "Amount exceeds the outstanding rental balance.",
      );
      for (const line of lines)
        b.payments.push({
          ...entry,
          ...line,
          id: id("txn"),
          note: entry.note || "Rental payment",
        });
    } else if (op === "rentalRefund") {
      requireValue(amount <= -q.due, "Refund cannot exceed the rental credit.");
      b.payments.push({
        ...entry,
        amount: -amount,
        note: entry.note || "Rental advance refunded",
      });
    } else if (op === "deposit") {
      requireValue(b.status !== "Cancelled", "This reservation was cancelled.");
      b.deposits.push({ ...entry, type: "Collected" });
    } else {
      requireValue(
        amount <= q.deposit,
        "Amount exceeds the refundable security held.",
      );
      if (op === "applyDeposit") {
        requireValue(
          amount <= q.due && b.status === "Completed" && entry.note,
          "Enter the reason and an amount within the final balance.",
        );
        b.payments.push({ ...entry, method: "From deposit" });
      }
      b.deposits.push({
        ...entry,
        type: op === "refund" ? "Refunded" : "Applied",
      });
    }
    record(
      b,
      at,
      u,
      {
        payment: "Payment received",
        rentalRefund: "Rental advance refunded",
        deposit: "Deposit received",
        refund: "Deposit refunded",
        applyDeposit: "Deposit applied to invoice",
      }[op],
    );
    return {
      id: b.id,
      ...(lines
        ? { paymentIds: b.payments.slice(-lines.length).map((x) => x.id) }
        : {}),
    };
  }
  if (op === "beginVideoRemoval" || op === "deleteVideo") {
    const customerFile = p.kind === "Customer document";
    const target = customerFile
      ? lookup(s.customers, p.bookingId, "Customer")
      : booking();
    const m = lookup(target.media || [], p.mediaId, "Video");
    requireValue(
      isVideo(m.mime) &&
        m.kind === p.kind &&
        m.id.startsWith(space + "/" + target.id + "/"),
      "Only a video attached to this record can be deleted.",
    );
    if (op === "beginVideoRemoval") {
      requireValue(
        m.name === p.name,
        "The file changed. Check its name before deleting.",
      );
      m.removing = true;
    } else {
      requireValue(m.removing, "Confirm video deletion first.");
      target.media = target.media.filter((x) => x.id !== m.id);
      if (!customerFile) record(target, at, u, "Video deleted · " + m.name);
    }
    return { id: target.id };
  }
  if (op === "media" || op === "paymentProof") {
    const customerFile = p.kind === "Customer document";
    const b = customerFile
      ? lookup(s.customers, p.bookingId, "Customer")
      : booking();
    b.media ??= [];
    if (p.kind === "Pickup fuel range")
      requireValue(
        p.mime?.startsWith("image/"),
        "Choose a pickup fuel range photo.",
      );
    option(
      p.kind,
      op === "paymentProof"
        ? ["Payment screenshot"]
        : [
            "Pickup evidence",
            "Return evidence",
            "Signed agreement",
            "Customer document",
            "Pickup fuel range",
          ],
      "attachment type",
    );
    requireValue(
      str(p.key).startsWith(space + "/" + b.id + "/"),
      "Invalid attachment.",
    );
    if (op === "paymentProof")
      requireValue(
        hasTransaction(b, p.paymentId) && p.mime?.startsWith("image/"),
        "Select a recorded payment and screenshot.",
      );
    b.media.push({
      ...(op === "paymentProof" ? { paymentId: p.paymentId } : {}),
      id: p.key,
      name: str(p.name, 120),
      kind: p.kind,
      mime: str(p.mime, 90),
      size: whole(p.size, "file size", 1, fileLimit(p.mime)),
      at,
      by: u.name,
    });
    if (!customerFile) record(b, at, u, p.kind + " attached");
    return { id: b.id };
  }
  if (op === "rate") {
    const c = car(),
      current = p.rateId ? lookup(c.rates, p.rateId, "Rate") : null;
    const r = {
      id: current?.id || id("rate"),
      label: needed(p.label, "package name", 70),
      hours: whole(p.hours, "package hours", 1, 8760),
      base: number(p.base, "base rental", 1),
      km: whole(p.km, "included kilometres"),
      extra: number(p.extra ?? c.defaultExtra, "extra-km rate"),
      active: !!p.activate,
      confirmedAt: p.activate ? at : null,
      confirmedBy: p.activate ? u.name : "",
    };
    if (current) Object.assign(current, r);
    else c.rates.push(r);
    return { id: c.id };
  }
  if (op === "car") {
    const c = p.carId
      ? car()
      : { id: id("car"), rates: [], state: "Available", odo: 0, photo: "" };
    const plate = str(p.plate, 32).toUpperCase();
    if (plate)
      requireValue(
        !s.cars.some((x) => x.id !== c.id && x.plate === plate),
        "That registration already belongs to another vehicle.",
      );
    const ownerId = str(p.ownerId, 90);
    if (ownerId) lookup(s.owners, ownerId, "Partner owner");
    const mode = option(
      p.mode || "Percentage of rent",
      ["Percentage of rent", "Fixed agency margin", "Owner fixed rate"],
      "commission model",
    );
    const gpsLink = str(p.gpsLink, 500);
    if (gpsLink)
      requireValue(
        /^https:\/\//i.test(gpsLink),
        "Use an HTTPS CARGET tracking link.",
      );
    const documents = {};
    for (const key of ["Insurance", "PUC", "RC", "Permit / fitness"])
      documents[key] = str(p.documents?.[key], 10);
    if ("defaultExtra" in p) {
      c.defaultExtra =
        p.defaultExtra === ""
          ? null
          : number(p.defaultExtra, "default excess kilometre price");
      if (p.applyExtra) {
        requireValue(
          c.defaultExtra != null,
          "Enter the kilometre price to apply.",
        );
        for (const rate of c.rates) rate.extra = c.defaultExtra;
      }
    }
    Object.assign(c, {
      name: needed(p.name, "vehicle model", 100),
      variant: str(p.variant, 65),
      category: str(p.category || "SUV", 35),
      plate,
      point: "Madhapur",
      seats: whole(p.seats ?? 5, "seats", 1, 20),
      fuel: str(p.fuel || "Diesel", 30),
      transmission: str(p.transmission || "Automatic", 30),
      odo: whole(p.odo ?? c.odo, "current odometer", c.odo),
      serviceKm: whole(p.serviceKm, "next service km"),
      serviceDate: str(p.serviceDate, 10),
      documents,
      gpsId: str(p.gpsId, 100),
      gpsLink,
      partner: {
        ownerId,
        mode,
        value: number(
          p.value,
          "partner rate",
          0,
          mode === "Percentage of rent" ? 100 : 1e7,
        ),
        unit: option(
          p.unit || "Per booking",
          ["Per booking", "Per rental unit"],
          "settlement unit",
        ),
      },
    });
    if (!p.carId) s.cars.push(c);
    return { id: c.id };
  }
  if (op === "ready") {
    const c = car();
    requireValue(
      !s.bookings.some((b) => b.carId === c.id && b.status === "Ongoing"),
      "Return the current trip first.",
    );
    c.state = option(
      p.state || "Available",
      ["Available", "Cleaning", "Maintenance", "Inactive"],
      "vehicle status",
    );
    return { id: c.id };
  }
  if (op === "block") {
    const c = car(),
      start = date(p.start, "start"),
      end = date(p.end, "end");
    requireValue(
      integerDate(end) > Math.max(now, integerDate(start)),
      "Choose a valid block end.",
    );
    const busy = intervals(s, c.id, "", now).find(
      (x) => integerDate(start) < x.end && integerDate(end) > x.start,
    );
    requireValue(
      !busy,
      "This block overlaps " + (busy?.label || "a booking") + ".",
    );
    s.blocks.push({
      id: id("block"),
      carId: c.id,
      start,
      end,
      type: option(
        p.type,
        ["Cleaning", "Maintenance", "Blocked"],
        "block type",
      ),
      note: needed(p.note, "block reason"),
      closed: false,
    });
    return { id: c.id };
  }
  if (op === "finishBlock") {
    const x = lookup(s.blocks, p.id, "Block");
    x.closed = true;
    x.closedAt = at;
    return { id: x.carId };
  }
  if (op === "issue") {
    const c = car();
    s.issues.push({
      id: id("issue"),
      carId: c.id,
      type: option(
        p.type,
        ["Outstanding challan", "Incident", "Breakdown", "Repair follow-up"],
        "action type",
      ),
      note: needed(p.note, "details"),
      amount: number(p.amount, "amount"),
      at,
      by: u.name,
      closed: false,
    });
    return { id: c.id };
  }
  if (op === "resolveIssue") {
    const x = lookup(s.issues, p.id, "Action");
    x.closed = true;
    x.closedAt = at;
    x.closedBy = u.name;
    return { id: x.carId };
  }
  if (op === "expense") {
    const c = car();
    s.expenses.push({
      id: id("expense"),
      carId: c.id,
      at,
      by: u.name,
      amount: number(p.amount, "expense", 0.01),
      category: needed(p.category, "expense category", 80),
      note: str(p.note),
    });
    return { id: c.id };
  }
  if (op === "owner") {
    const x = p.id ? lookup(s.owners, p.id, "Partner") : { id: id("partner") };
    x.name = needed(p.name, "partner name", 120);
    x.contact = str(p.contact, 35);
    if (!p.id) s.owners.push(x);
    return { id: x.id };
  }
  if (op === "payout") {
    const owner = lookup(s.owners, p.ownerId, "Partner"),
      amount = number(p.amount, "payout", 0.01);
    const earned = s.bookings
      .filter((b) => b.partner?.ownerId === owner.id)
      .reduce((v, b) => v + ownerShare(b), 0);
    const paid = s.payouts
      .filter((x) => x.ownerId === owner.id)
      .reduce((v, x) => v + x.amount, 0);
    requireValue(
      amount <= round(earned - paid),
      "Payout exceeds the partner balance payable.",
    );
    s.payouts.push({
      id: id("payout"),
      ownerId: owner.id,
      amount,
      method: option(p.method || "Bank transfer", METHODS, "payment method"),
      note: str(p.note),
      at,
      by: u.name,
    });
    return { id: owner.id };
  }
  if (op === "settings") {
    conf.bufferMinutes = whole(p.bufferMinutes, "turnaround time", 0, 1440);
    conf.inventory = Object.fromEntries(
      GEAR.map((k) => [
        k,
        whole(p.inventory?.[k], k, 0, Number.MAX_SAFE_INTEGER),
      ]),
    );
    conf.offer = {
      active: !!p.active,
      freeKm: !!p.freeKm,
      fuel: needed(p.fuel || "Full tank at pickup", "offer fuel terms", 180),
      cars: (p.cars || []).filter((k) => find(s.cars, k)),
    };
    return {};
  }
  throw new FleetError("Unknown operation.");
}

function contact(v) {
  const phone = str(v, 24);
  requireValue(
    !phone || /^[+\d\s()-]{7,24}$/.test(phone),
    "Enter a valid reference phone number.",
  );
  return phone;
}
function customItems(values = []) {
  requireValue(Array.isArray(values), "Add each security item separately.");
  return values.map((x) => str(x, 200)).filter(Boolean);
}
function uniqueItems(labels) {
  requireValue(
    new Set(labels.map((x) => x.trim().toLowerCase())).size === labels.length,
    "Give each security item a unique description.",
  );
}
function checkHeldVehicle(s, bookingId, value) {
  const plate = (v) =>
    String(v || "")
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "");
  if (!plate(value)) return;
  requireValue(
    !s.bookings.some(
      (b) =>
        b.id !== bookingId &&
        plate(b.custody?.bike) === plate(value) &&
        b.custody.items.some(
          (i) =>
            ["Vehicle", "Two-wheeler"].includes(i.label) &&
            !i.voided &&
            !i.releasedAt,
        ),
    ),
    "This vehicle is already held for another booking.",
  );
}
function adjustPrice(b, pricing, previous) {
  if (!pricing) return;
  if (previous) {
    const current = {
      base: b.rate.base,
      km: b.rate.km,
      extra: b.rate.extra,
      discount: b.discount || 0,
      discountType: b.discountType || "Flat ₹",
      discountReason: b.discountReason || "",
    };
    requireValue(
      Object.entries(current).every(([k, v]) => previous[k] === v),
      "Prices changed at another desk. Reopen this booking to check the current quote.",
    );
  }
  if (pricing.base != null) b.rate.base = number(pricing.base, "package price");
  if (pricing.km != null) b.rate.km = whole(pricing.km, "included km");
  if (pricing.extra != null)
    b.rate.extra = number(pricing.extra, "extra km price");
  if (pricing.discount != null)
    b.discount = number(
      pricing.discount,
      "discount",
      0,
      Number.MAX_SAFE_INTEGER / 100,
    );
  if (pricing.discountType != null)
    b.discountType = option(
      pricing.discountType,
      ["Flat ₹", "Percent"],
      "discount type",
    );
  if (pricing.discountReason != null)
    b.discountReason = str(pricing.discountReason);
  b.flexibleDiscount = true;
}
function correctBooking(s, b, p, u, at, now, space) {
  const fields = editableFields(s, b, u.role);
  const originalCar = b.carId,
    oldReturn = b.returned && { ...b.returned },
    oldOut = b.handover && { ...b.handover };
  const entries = Object.entries(p.changes || {}),
    add = customItems(p.customItems);
  requireValue(entries.length || add.length, "Change a field before saving.");
  for (const [path, v] of entries) {
    const field = fields.find((f) => f.path === path);
    requireValue(
      field,
      "This field is unavailable for your role or booking stage.",
    );
    const { label, type, choices, set } = field;
    requireValue(
      p.before && p.before[path] === field.value,
      "This record changed on another device. Reopen the editor and review the latest values.",
    );
    let value;
    switch (type) {
      case "datetime-local":
        value = date(v, label);
        break;
      case "hours":
        value = whole(v, label, 1, 8760);
        break;
      case "range":
      case "whole":
        value = whole(v, label, 0, Number.MAX_SAFE_INTEGER);
        break;
      case "money":
        value = number(v, label, 0, Number.MAX_SAFE_INTEGER / 100);
        break;
      case "negative":
        value = number(v, label, -Number.MAX_SAFE_INTEGER / 100, 0);
        break;
      case "select":
        value = option(
          v,
          choices.map((c) => c.value ?? c),
          label,
        );
        break;
      case "required":
        value = needed(v, label, 200);
        break;
      case "check":
        requireValue(typeof v === "boolean", "Select a valid option.");
        value = v;
        break;
      case "tel":
        value = contact(v);
        break;
      default:
        value = str(v, type === "area" ? 2000 : 600);
    }
    set(value);
    if (path === "discount" || path === "discountType")
      b.flexibleDiscount = true;
    if (path.startsWith("media.") && path.endsWith(".name"))
      requireValue(
        value.length <= 120,
        "Shorten the file name to 120 characters.",
      );
    if (
      path === "custody.bike" &&
      value &&
      !b.custody.items.some(
        (x) => !x.voided && ["Vehicle", "Two-wheeler"].includes(x.label),
      ) &&
      !add.includes("Vehicle")
    )
      add.push("Vehicle");
  }
  if (add.length) {
    requireValue(
      b.custody && ["Owner", "Handover"].includes(u.role),
      "Security can only be added by authorised handover staff.",
    );
    for (const label of add)
      b.custody.items.push({ label, receivedAt: at, receivedBy: u.name });
  }
  if (b.custody) {
    uniqueItems(b.custody.items.map((i) => i.label));
    if (
      b.custody.items.some((i) => i.voided) &&
      entries.some(([path, v]) => path.endsWith(".voided") && v)
    )
      requireValue(
        str(p.reason),
        "Explain why this security item was entered in error.",
      );
    if (
      b.custody.items.some(
        (i) =>
          ["Vehicle", "Two-wheeler"].includes(i.label) &&
          !i.voided &&
          !i.releasedAt,
      )
    )
      checkHeldVehicle(s, b.id, b.custody.bike);
    for (const i of b.custody.items)
      requireValue(
        !i.releasedAt || i.releasedAt >= i.receivedAt,
        "Security cannot be released before it is received.",
      );
  }
  const c = carOf(s, b);
  requireValue(
    c && customerOf(s, b),
    "Choose an existing vehicle and customer.",
  );
  requireValue(b.start < b.end, "Return time must follow pickup time.");
  if (
    entries.some(([k]) => ["carId", "start", "end"].includes(k)) &&
    ["Reserved", "Ongoing"].includes(b.status)
  )
    assertSlot(s, c, b.start, b.end, b.id, now);
  if (b.status === "Ongoing")
    requireValue(
      !s.bookings.some(
        (x) => x.id !== b.id && x.status === "Ongoing" && x.carId === c.id,
      ),
      "This car is already on another trip.",
    );
  if (b.carId !== originalCar) {
    requireValue(
      c.plate && availableRates(c, space).length,
      "Choose a registered car with approved rates.",
    );
    b.partner = { ...c.partner };
  }
  if (b.returned) {
    requireValue(
      b.returned.odo >= b.handover.odo,
      "Return kilometres cannot be lower than pickup.",
    );
    requireValue(
      b.returned.at >= b.handover.at,
      "Return must follow handover.",
    );
    if (b.returned.charges?.["Documented damage"])
      requireValue(
        b.returned.damage ||
          b.media.some((m) => !m.archived && m.kind === "Return evidence"),
        "Document the damage.",
      );
  }
  for (const d of b.deposits.filter((d) => d.type === "Applied")) {
    const mirror = b.payments.find(
      (x) => x.id === d.id && x.method === "From deposit",
    );
    requireValue(mirror, "Applied deposit entry is missing.");
    Object.assign(mirror, { amount: d.amount, note: d.note, at: d.at });
    requireValue(d.note, "Include a reason when applying a deposit.");
  }
  requireValue(
    bill(b).deposit >= 0,
    "Refunds and applications cannot exceed the collected deposit.",
  );
  // Historical corrections must not reset a later trip or an intervening service.
  const inspected = b.returned || b.handover,
    old = oldReturn || oldOut;
  if (
    inspected &&
    !s.bookings.some(
      (x) =>
        x.id !== b.id &&
        x.carId === b.carId &&
        x.handover &&
        (x.status === "Ongoing" ||
          (x.returned || x.handover).at > inspected.at),
    )
  ) {
    if (
      (inspected.odo !== old.odo && c.odo === old.odo) ||
      (b.carId !== originalCar && inspected.odo >= c.odo)
    )
      c.odo = inspected.odo;
    if (
      b.returned &&
      oldReturn.disposition !== b.returned.disposition &&
      c.state === oldReturn.disposition
    )
      c.state = b.returned.disposition;
  }
  return { id: b.id };
}

// Existing records and the immutable edit entries share the same D1 transaction.
// Ordinary movements remain in the timeline. Corrections also notify the owner.
export function apply(s, op, p, u, space, now = Date.now()) {
  if (space !== "live") throw new FleetError("Unknown workspace.");
  const customerFile =
    (op === "media" || op === "deleteVideo") && p.kind === "Customer document";
  const customerChange = op === "customer" || customerFile;
  const target = customerChange
    ? find(s.customers, customerFile ? p.bookingId : p.id)
    : find(s.bookings, p.bookingId);
  const action = {
    correct: "Booking corrected",
    customer: "Customer updated",
    extend: "Booking extended",
    return: "Return price updated",
    media: customerFile ? "Customer document added" : p.kind + " added",
    paymentProof: "Payment proof added",
    deleteVideo: "Video deleted",
    cancel: "Reservation cancelled",
  }[op];
  const before = target && action ? structuredClone(target) : null;
  const result = execute(s, op, p, u, space, now);
  if (before) {
    // Compare only the removed file, not the shifted array indexes of other attachments.
    const removed =
      op === "deleteVideo"
        ? before.media.find((m) => m.id === p.mediaId)
        : null;
    const changes = removed
      ? [
          { path: "video.name", before: removed.name, after: "Deleted" },
          { path: "video.kind", before: removed.kind, after: null },
          { path: "video.bytes", before: removed.size, after: 0 },
          { path: "video.uploadedBy", before: removed.by, after: null },
          { path: "video.uploadedAt", before: removed.at, after: null },
        ]
      : differences(before, target);
    if (op === "correct")
      requireValue(changes.length, "There are no changes to save.");
    if (op === "return") {
      // The rest of the return is a new inspection, not an edit to the quote.
      const prices = changes.filter(({ path }) =>
        /^(rate\.|discount|deliveryFee)/.test(path),
      );
      if (!prices.length) return result;
      changes.splice(0, changes.length, ...prices);
    }
    if (!changes.length) return result;
    const at = new Date(now).toISOString();
    target.editedAt = at;
    target.editedBy = u.name;
    if (op === "correct")
      record(
        target,
        at,
        u,
        "Edited · " + (str(p.reason, 300) || "Booking details corrected"),
      );
    (s.edits ??= []).push({
      id: id("edit"),
      bookingId: customerChange ? null : target.id,
      customerId: customerChange ? target.id : target.customerId,
      at,
      by: u.name,
      actor: u.email,
      role: u.role,
      action,
      reason: str(p.reason, 300),
      changes,
      readAt: null,
    });
  }
  return result;
}
