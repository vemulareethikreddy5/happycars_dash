export const HOUR = 3600000;
export const DAY = 24 * HOUR;
export const ZONE = "Asia/Kolkata";
export const KINDS = [
  "settings",
  "cars",
  "customers",
  "bookings",
  "owners",
  "payouts",
  "expenses",
  "blocks",
  "issues",
  "edits",
];
export const ITEMS = ["Vehicle", "Original RC", "Blank cheque"];
export const GEAR = ["Tents", "Chairs", "Speakers"];
export const ROLES = ["Owner", "Booking desk", "Handover", "Accounts"];
export const METHODS = ["Cash", "UPI", "Bank transfer"];
export const CHARGES = [
  "Toll / FASTag",
  "Late fee",
  "Fuel",
  "Documented damage",
  "Other agreed charge",
];
export const money = (n) =>
  "₹" +
  Number(n || 0).toLocaleString("en-IN", {
    minimumFractionDigits: Number.isInteger(round(Number(n || 0))) ? 0 : 2,
    maximumFractionDigits: 2,
  });
export const round = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
export const find = (rows, id) => rows.find((r) => r.id === id);
export const settings = (s) => s.settings[0];
export const carOf = (s, b) => find(s.cars, b.carId);
export const customerOf = (s, b) => find(s.customers, b.customerId);
export const groupName = (c) => c.name + (c.variant ? " · " + c.variant : "");
export const integerDate = (value) => new Date(value).getTime();
export const inIST = (t) =>
  new Date(new Date(t).getTime() + 19800000).toISOString().slice(0, 16);
export const fromIST = (local) => new Date(local + "+05:30").toISOString();
export const dateKey = (t) => inIST(t).slice(0, 10);
export const dayStart = (t) => Date.parse(dateKey(t) + "T00:00:00+05:30");
export function fmt(t, mode = "short") {
  if (!t) return "—";
  const opts =
    mode === "long"
      ? { weekday: "long", day: "numeric", month: "long", year: "numeric" }
      : mode === "date"
        ? { day: "numeric", month: "short", year: "numeric" }
        : mode === "time"
          ? { hour: "numeric", minute: "2-digit", hour12: true }
          : {
              day: "numeric",
              month: "short",
              hour: "numeric",
              minute: "2-digit",
              hour12: true,
            };
  return new Intl.DateTimeFormat("en-IN", { ...opts, timeZone: ZONE }).format(
    new Date(t),
  );
}
export function rangeFor(period, custom, now = Date.now()) {
  if (period === "Today") return [dayStart(now), dayStart(now) + DAY];
  if (period === "Custom range" && custom?.from && custom?.to)
    return [
      Date.parse(custom.from + "T00:00:00+05:30"),
      Date.parse(custom.to + "T00:00:00+05:30") + DAY,
    ];
  const first = dateKey(now).slice(0, 7) + "-01";
  const date = new Date(first + "T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + 1);
  return [
    Date.parse(first + "T00:00:00+05:30"),
    Date.parse(date.toISOString().slice(0, 10) + "T00:00:00+05:30"),
  ];
}
export const within = (t, r) =>
  t && integerDate(t) >= r[0] && integerDate(t) < r[1];
export const isOverdue = (b, now = Date.now()) =>
  b.status === "Ongoing" && integerDate(b.end) < now;
export const displayStatus = (b, now = Date.now()) =>
  isOverdue(b, now) ? "Late return" : b.status;
export const activeTrip = (s, id) =>
  s.bookings.find((b) => b.carId === id && b.status === "Ongoing");
export function carStatus(s, c, now = Date.now()) {
  const trip = activeTrip(s, c.id);
  if (trip) return isOverdue(trip, now) ? "Overdue" : "On trip";
  if (c.state !== "Available") return c.state;
  const block = s.blocks.find(
    (x) =>
      x.carId === c.id &&
      !x.closed &&
      integerDate(x.start) <= now &&
      now < integerDate(x.end),
  );
  if (block) return block.type;
  const reservation = s.bookings.find(
    (b) =>
      b.carId === c.id &&
      b.status === "Reserved" &&
      integerDate(b.start) <= now &&
      now < integerDate(b.end),
  );
  return reservation ? "Reserved" : "Available";
}
export function intervals(s, carId, except = "", now = Date.now()) {
  const pad = (settings(s).bufferMinutes || 0) * 60000;
  const bookings = s.bookings
    .filter(
      (b) =>
        b.carId === carId &&
        b.id !== except &&
        ["Reserved", "Ongoing"].includes(b.status),
    )
    .map((b) => ({
      start: integerDate(b.handover?.at || b.start),
      end: isOverdue(b, now) ? Infinity : integerDate(b.end) + pad,
      label: b.id + " · " + (customerOf(s, b)?.name || "Renter"),
      id: b.id,
      type: b.status,
    }));
  return bookings
    .concat(
      s.blocks
        .filter((b) => b.carId === carId && !b.closed)
        .map((b) => ({
          start: integerDate(b.start),
          end: integerDate(b.end),
          label: b.type + " · " + b.note,
          id: b.id,
          type: b.type,
        })),
    )
    .sort((a, b) => a.start - b.start);
}
export function conflict(
  s,
  carId,
  start,
  end,
  except = "",
  now = Date.now(),
  blocksOnly = false,
) {
  const c = find(s.cars, carId);
  if (!c) return { label: "Vehicle unavailable" };
  if (c.state !== "Available") return { label: c.state, end: Infinity };
  const from = integerDate(start),
    to = integerDate(end) + (settings(s).bufferMinutes || 0) * 60000;
  return (
    intervals(s, carId, except, now).find(
      (x) =>
        (!blocksOnly || !["Reserved", "Ongoing"].includes(x.type)) &&
        from < x.end &&
        to > x.start,
    ) || null
  );
}
export function nextFree(s, c, start, end, now = Date.now()) {
  if (c.state !== "Available") return null;
  let t = integerDate(start);
  const duration =
    Math.max(1, integerDate(end) - t) +
    (settings(s).bufferMinutes || 0) * 60000;
  for (const x of intervals(s, c.id, "", now)) {
    if (t + duration <= x.start) break;
    if (t < x.end && t + duration > x.start) t = x.end;
  }
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
export function price(
  rate,
  start,
  end,
  offer,
  discount = 0,
  discountType = "Flat ₹",
  delivery = 0,
  flexible = false,
) {
  if (!rate)
    return {
      units: 0,
      free: 0,
      rent: 0,
      km: 0,
      discount: 0,
      delivery: 0,
      total: 0,
    };
  const units = Math.max(
    1,
    Math.ceil((integerDate(end) - integerDate(start)) / (HOUR * rate.hours)),
  );
  const free = offer?.active && rate.hours === 24 ? Math.floor(units / 8) : 0;
  const rent = round((units - free) * rate.base);
  const reduction = round(
    Math.min(
      flexible ? rent + delivery : rent,
      Math.max(
        0,
        discountType === "Percent" ? (rent * discount) / 100 : discount,
      ),
    ),
  );
  return {
    units,
    free,
    rent,
    km: (units - (offer?.freeKm === false ? free : 0)) * rate.km,
    discount: reduction,
    delivery: round(delivery),
    total: round(rent - reduction + delivery),
  };
}
export function hasTransaction(booking, id) {
  return (
    !!booking &&
    [booking.payments, booking.deposits].some((ledger) =>
      ledger?.some((entry) => entry.id === id),
    )
  );
}
export function bill(b, returned = b.returned) {
  const quote =
    b.status === "Cancelled"
      ? {
          units: 0,
          free: 0,
          rent: 0,
          km: 0,
          discount: 0,
          delivery: 0,
          total: 0,
        }
      : price(
          b.rate,
          b.start,
          b.end,
          b.offer,
          b.discount,
          b.discountType,
          b.deliveryFee,
          b.flexibleDiscount,
        );
  const distance =
    returned && b.handover ? Math.max(0, returned.odo - b.handover.odo) : 0;
  const excess = Math.max(0, distance - quote.km);
  const excessFee = round(excess * b.rate.extra);
  const charges = Object.values(returned?.charges || {}).reduce(
    (sum, x) => sum + Number(x || 0),
    0,
  );
  const gross = round(quote.rent + quote.delivery + excessFee + charges);
  const discount =
    b.flexibleDiscount && b.status !== "Cancelled"
      ? round(
          Math.min(
            gross,
            b.discountType === "Percent"
              ? (quote.rent * b.discount) / 100
              : b.discount,
          ),
        )
      : quote.discount;
  const total = round(gross - discount);
  const paid = round((b.payments || []).reduce((sum, p) => sum + p.amount, 0));
  const deposit = round(
    (b.deposits || []).reduce(
      (sum, p) => sum + (p.type === "Collected" ? p.amount : -p.amount),
      0,
    ),
  );
  return {
    ...quote,
    discount,
    distance,
    excess,
    excessFee,
    charges,
    total,
    paid,
    due: round(total - paid),
    deposit,
  };
}
export function ownerShare(b) {
  if (b.status !== "Completed" || !b.partner?.ownerId) return 0;
  const q = bill(b),
    rent = Math.max(0, round(q.rent - q.discount));
  const multiple = b.partner.unit === "Per rental unit" ? q.units : 1;
  const v = b.partner.value || 0;
  if (b.partner.mode === "Percentage of rent") return round((rent * v) / 100);
  if (b.partner.mode === "Fixed agency margin")
    return round(Math.max(0, rent - v * multiple));
  return round(v * multiple);
}
export function retained(b) {
  const q = bill(b);
  return round(
    q.rent -
      q.discount +
      q.excessFee +
      q.delivery +
      Number(b.returned?.charges?.["Late fee"] || 0) -
      ownerShare(b),
  );
}
export const availableRates = (c, space = "live") =>
  space === "live" ? c?.rates.filter((r) => r.active) || [] : [];
export function metrics(s, periodRange, now = Date.now()) {
  const current = s.bookings.filter((b) => within(b.created, periodRange)),
    trips = s.bookings.filter((b) => b.status === "Ongoing");
  const completed = s.bookings.filter(
    (b) => b.status === "Completed" && within(b.returned?.at, periodRange),
  );
  const receipts = s.bookings.flatMap((b) =>
    b.payments
      .filter((p) => within(p.at, periodRange))
      .map((p) => ({ ...p, bookingId: b.id })),
  );
  const payouts = s.payouts.filter((p) => within(p.at, periodRange)),
    costs = s.expenses.filter((p) => within(p.at, periodRange));
  const today = [dayStart(now), dayStart(now) + DAY];
  return {
    current,
    trips,
    completed,
    receipts,
    payouts,
    costs,
    collection: round(receipts.reduce((t, p) => t + p.amount, 0)),
    profit: round(
      completed.reduce((t, b) => t + retained(b), 0) -
        costs.reduce((t, p) => t + p.amount, 0),
    ),
    payoutAmount: round(payouts.reduce((t, p) => t + p.amount, 0)),
    available: s.cars.filter((c) => carStatus(s, c, now) === "Available"),
    todayBookings: s.bookings.filter((b) => within(b.created, today)),
    todayReturns: s.bookings.filter(
      (b) =>
        b.status !== "Cancelled" &&
        (b.returned ? within(b.returned.at, today) : within(b.end, today)),
    ),
    overdue: trips.filter((b) => isOverdue(b, now)),
    missed: s.bookings.filter(
      (b) => b.status === "Reserved" && integerDate(b.start) < now,
    ),
    upcoming: s.bookings
      .filter((b) => b.status === "Reserved")
      .sort((a, b) => integerDate(a.start) - integerDate(b.start)),
    deposit: round(s.bookings.reduce((sum, b) => sum + bill(b).deposit, 0)),
  };
}
export function actions(s, now = Date.now()) {
  const list = [];
  for (const b of s.bookings) {
    const name = groupName(carOf(s, b)),
      link = "booking/" + b.id;
    if (isOverdue(b, now)) {
      const next = s.bookings
        .filter((x) => x.carId === b.carId && x.status === "Reserved")
        .sort((a, c) => integerDate(a.start) - integerDate(c.start))[0];
      list.push({
        title: "Overdue return",
        subject: name,
        detail:
          b.id +
          " · Due " +
          fmt(b.end) +
          (next
            ? " · Next " + customerOf(s, next).name + " (" + next.id + ")"
            : ""),
        link,
        priority: "Urgent",
      });
    }
    if (b.status === "Reserved" && integerDate(b.start) < now)
      list.push({
        title: "Missed pickup",
        subject: name,
        detail: b.id + " · " + fmt(b.start),
        link,
        priority: "Review",
      });
    if (
      b.status === "Completed" &&
      b.custody?.items.some((i) => !i.voided && !i.releasedAt)
    )
      list.push({
        title: "Security awaiting release",
        subject: name,
        detail: b.id + " · " + customerOf(s, b).name,
        link,
        priority: "Review",
      });
    if (bill(b).due < 0)
      list.push({
        title: "Rental advance refund pending",
        subject: money(-bill(b).due),
        detail: b.id + " · " + customerOf(s, b).name,
        link,
        priority: "Review",
      });
    if (["Cancelled", "Completed"].includes(b.status) && bill(b).deposit > 0)
      list.push({
        title: "Refund pending",
        subject: money(bill(b).deposit),
        detail: b.id + " · " + customerOf(s, b).name,
        link,
        priority: "Review",
      });
  }
  for (const c of s.cars) {
    if (
      (c.serviceKm && c.serviceKm - c.odo <= 500) ||
      (c.serviceDate && integerDate(c.serviceDate) <= now + 7 * DAY)
    )
      list.push({
        title: "Service due",
        subject: groupName(c),
        detail: [
          c.serviceKm && c.serviceKm + " km",
          c.serviceDate && fmt(c.serviceDate, "date"),
        ]
          .filter(Boolean)
          .join(" · "),
        link: "car/" + c.id,
        priority: "Review",
      });
    for (const [doc, dt] of Object.entries(c.documents || {}))
      if (dt && integerDate(dt) <= now + 30 * DAY)
        list.push({
          title: "Document expiry",
          subject: groupName(c),
          detail: doc + " · " + fmt(dt, "date"),
          link: "car/" + c.id,
          priority: integerDate(dt) < now ? "Urgent" : "Review",
        });
  }
  for (const x of s.issues.filter((x) => !x.closed))
    list.push({
      title: x.type,
      subject: groupName(find(s.cars, x.carId)),
      detail: x.note + (x.amount ? " · " + money(x.amount) : ""),
      link: "car/" + x.carId,
      priority: "Review",
      issueId: x.id,
    });
  return list.sort(
    (a, b) => Number(b.priority === "Urgent") - Number(a.priority === "Urgent"),
  );
}
