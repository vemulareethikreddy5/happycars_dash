import {
  bill,
  ownerShare,
  carOf,
  customerOf,
  groupName,
  find,
  money,
  GEAR,
  CHARGES,
  carStatus,
} from "./fleet.mjs";
import { relatedEdits, changeLabel, displayValue } from "./corrections.mjs";
const indianTime = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  dateStyle: "medium",
  timeStyle: "medium",
});
export const stamp = (t) => (t ? indianTime.format(new Date(t)) : "—");
const rs = (n) => money(n).replace("₹", "INR ");
const yes = (v) => (v == null ? "—" : v ? "Yes" : "No");
const byline = (x) => stamp(x.at) + " · " + x.by;

export function bookingReport(s, b, space, now = Date.now()) {
  const c = carOf(s, b),
    customer = customerOf(s, b),
    q = bill(b);
  const files = [...(customer.media || []), ...b.media].filter(
    (m) => !m.removing,
  );
  const edits = relatedEdits(s, b);
  const sections = [];
  function section(title, rows) {
    sections.push({
      title,
      rows: rows.map(([key, value]) => [
        key,
        value == null || value === "" ? "—" : String(value),
      ]),
    });
  }
  section("Reservation", [
    [
      "Customer",
      customer.name + " · " + (customer.phone || "No phone recorded"),
    ],
    ["Rental vehicle", groupName(c) + " · " + (c.plate || "No plate recorded")],
    [
      "Vehicle details",
      [c.id, c.category, c.transmission, c.fuel, c.seats && c.seats + " seats"]
        .filter(Boolean)
        .join(" · "),
    ],
    ["Vehicle now", carStatus(s, c, now)],
    ["Booked by", b.creator + " · " + stamp(b.created)],
    ["Pickup", stamp(b.start) + " · " + b.pickupMode],
    ["Expected return", stamp(b.end)],
    ["Pickup point", b.point + " · " + b.delivery],
    ["Outstation destination", b.destination],
    [
      "Accessories",
      GEAR.map((k) => k + " × " + (b.gear?.[k] || 0)).join(" · "),
    ],
    ["Other accessories", b.customGear],
    ["Trip notes", b.notes],
  ]);
  section("Customer & documents", [
    ["Customer ID", customer.id],
    ["Name", customer.name],
    ["Phone", customer.phone],
    ["Current address", customer.address],
    ...(customer.dl ? [["Licence on file", customer.dl]] : []),
    ["Licence expiry", customer.expiry],
    [
      "Original licence verified",
      customer.checked
        ? "Yes · " + customer.checkedBy + " · " + stamp(customer.checkedAt)
        : "Pending",
    ],
    ["Customer documents", (customer.media || []).length + " attached"],
    ["Signed paper reference", b.handover?.agreement],
    [
      "Signed agreement",
      b.media.some((m) => m.kind === "Signed agreement" && !m.archived)
        ? "Attached"
        : b.handover?.agreement
          ? "On paper"
          : "Pending",
    ],
  ]);
  section("Package & pricing", [
    [
      "Saved package",
      b.rate.label + " · " + b.rate.hours + " hours · " + b.rate.km + " km",
    ],
    ["Rate per package", rs(b.rate.base)],
    ["Excess kilometre rate", rs(b.rate.extra) + " / km"],
    ["Units / complimentary", q.units + " / " + q.free],
    [
      "Seven-day offer",
      b.offer?.active
        ? "Active · " +
          (b.offer.fuel || "") +
          " · free-day km " +
          yes(b.offer.freeKm)
        : "Inactive",
    ],
    [
      "Discount entered",
      b.discountType === "Percent" ? b.discount + "%" : rs(b.discount),
    ],
    ["Discount reason", b.discountReason],
    ["Included distance", q.km + " km"],
  ]);
  const h = b.handover,
    r = b.returned;
  for (const [label, x] of [
    ["Pickup inspection", h],
    ["Return inspection", r],
  ]) {
    section(
      label,
      x
        ? [
            ["Recorded", byline(x)],
            ["Odometer", x.odo + " km"],
            [
              "Fuel range",
              x.fuelRangeKm != null ? x.fuelRangeKm + " km" : x.fuel,
            ],
            ["Accessories", x.accessories],
            ["Vehicle condition", x.damage],
            ["Acknowledgement", x.ack],
            ...(x === h
              ? [
                  ["Licence check at pickup", yes(x.licenceChecked)],
                  ["Reference 1 · phone", x.reference1],
                  ["Reference 2 · phone", x.reference2],
                ]
              : [["Return disposition", x.disposition]]),
          ]
        : [["Status", b.status === "Cancelled" ? "Cancelled" : "Pending"]],
    );
  }
  const security = b.custody;
  section("Physical security & releases", [
    ["Registration", security?.bike],
    ...(security?.year ? [["Vehicle year", security.year]] : []),
    ["Parking", security?.location],
    ...(security?.items?.length
      ? security.items.flatMap((item, i) => [
          [
            "Item " + (i + 1),
            item.label + (item.voided ? " · entered in error" : ""),
          ],
          ["Received", stamp(item.receivedAt) + " · " + item.receivedBy],
          [
            "Release",
            item.releasedAt
              ? stamp(item.releasedAt) +
                " · " +
                item.releasedBy +
                " to " +
                item.to
              : item.voided
                ? "Voided"
                : "Held · pending release",
          ],
        ])
      : [["Items", h ? "None received" : "Awaiting handover"]]),
  ]);
  section(r ? "Itemised invoice" : "Rental quote · " + b.status, [
    ["Base rental", rs(q.rent)],
    ["Delivery", rs(q.delivery)],
    ["Distance driven", r ? q.distance + " km" : "Pending"],
    [
      "Excess distance",
      r
        ? q.excess + " km × " + rs(b.rate.extra) + " = " + rs(q.excessFee)
        : "Pending",
    ],
    ...CHARGES.map((k) => [k, r ? rs(r.charges?.[k] || 0) : "Pending"]),
    ["Discount applied", rs(q.discount)],
    ["Total", rs(q.total)],
    ["Net paid", rs(q.paid)],
    [q.due < 0 ? "Rental credit" : "Balance due", rs(Math.abs(q.due))],
    ["Cash security held", rs(q.deposit)],
  ]);
  for (const [title, ledger] of [
    ["Rental payments & refunds", b.payments],
    ["Refundable deposit ledger", b.deposits],
  ]) {
    section(
      title,
      ledger.length
        ? ledger.flatMap((x, i) => [
            [
              i + 1 + " · " + (x.type || x.method),
              rs(x.amount) + " · " + x.method + " · " + (x.note || ""),
            ],
            ["Transaction", x.id],
            ["Recorded", byline(x)],
          ])
        : [["Transactions", "None recorded"]],
    );
  }
  if (b.partner?.ownerId)
    section("Partner settlement", [
      ["Partner", find(s.owners, b.partner.ownerId)?.name || b.partner.ownerId],
      [
        "Arrangement",
        b.partner.mode +
          " · " +
          b.partner.value +
          " · " +
          (b.partner.unit || ""),
      ],
      ["Owner share", rs(ownerShare(b))],
    ]);
  section(
    "Activity",
    b.history.map((x) => [stamp(x.at), x.by + " · " + x.event]),
  );
  const value = (x) =>
    typeof x === "string" &&
    /^\d{4}-\d{2}-\d{2}T.*Z$/.test(x) &&
    Number.isFinite(Date.parse(x))
      ? stamp(x)
      : displayValue(x);
  for (const e of edits)
    section("Edit · " + e.action, [
      ["Edited by", byline(e) + " · " + e.role + " · " + e.actor],
      ["Reason", e.reason],
      ...e.changes.map((ch) => [
        changeLabel(ch.path),
        "Before  ·  " + value(ch.before) + "\nAfter  ·  " + value(ch.after),
      ]),
      [
        "Owner review",
        e.readAt ? e.readBy + " · " + stamp(e.readAt) : "Unread",
      ],
    ]);
  section(
    "Original attachments · " + files.length,
    files.length
      ? [
          [
            "How to open",
            "All original files are embedded. Use the Attachments panel in a desktop PDF reader for videos, protected documents and other files without a page preview.",
          ],
          ...files.flatMap((m, i) => [
            [
              String(i + 1).padStart(2, "0") + " · " + m.kind,
              m.name + (m.archived ? " · superseded" : ""),
            ],
            [
              "Uploaded",
              byline(m) + " · " + m.mime + " · " + m.size + " bytes",
            ],
            ...(m.paymentId ? [["Transaction", m.paymentId]] : []),
          ]),
        ]
      : [["Files", "None uploaded"]],
  );
  return {
    id: b.id,
    space,
    status: b.status,
    created: stamp(now),
    files,
    sections,
    summary: [
      [r ? "Invoice" : "Quote", rs(q.total)],
      ["Net paid", rs(q.paid)],
      [q.due < 0 ? "Credit" : "Due", rs(Math.abs(q.due))],
      ["Deposit held", rs(q.deposit)],
    ],
  };
}
