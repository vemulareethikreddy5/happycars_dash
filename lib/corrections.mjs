import { CHARGES, GEAR, METHODS, groupName } from "./fleet.mjs";

// Both the form and the command handler use this list. User-supplied paths
// are never used to traverse or update a stored object.
export function editableFields(s, b, role) {
  const desk = ["Owner", "Booking desk"].includes(role),
    trip = ["Owner", "Handover"].includes(role),
    finance = ["Owner", "Accounts"].includes(role);
  const fields = [];
  function add(group, prefix, items) {
    for (const [key, label, type = "text", choices] of items) {
      const path = prefix + key;
      const keys = path.split(".");
      const leaf = keys.pop();
      const parent = keys.reduce((o, k) => o?.[k], b);
      if (!parent) continue;
      fields.push({
        group,
        path,
        label,
        type,
        choices,
        value: parent[leaf] ?? "",
        set(value) {
          parent[leaf] = value;
        },
      });
    }
  }
  if (desk) {
    add("Booking & vehicle", "", [
      [
        "carId",
        "Rental vehicle",
        "select",
        s.cars.map((c) => ({
          value: c.id,
          label: groupName(c) + (c.plate ? " · " + c.plate : ""),
        })),
      ],
      [
        "customerId",
        "Customer on booking",
        "select",
        s.customers.map((c) => ({
          value: c.id,
          label: c.name + " · " + (c.phone || c.id),
        })),
      ],
      ["start", "Pickup · IST", "datetime-local"],
      ["end", "Expected return · IST", "datetime-local"],
      ["pickupMode", "Pickup mode", "select", ["Scheduled", "Instant"]],
      ["delivery", "Delivery", "select", ["Service point", "Doorstep"]],
      ["point", "Pickup address", "required"],
      ["destination", "Destination"],
      ["notes", "Booking notes", "area"],
    ]);
  }
  if (desk || trip) {
    add(
      "Trip accessories",
      "gear.",
      GEAR.map((k) => [k, k, "whole"]),
    );
    add("Trip accessories", "", [
      ["customGear", "Other accessories / notes", "area"],
    ]);
  }
  if (desk || finance || trip) {
    const section = "Package, price & discount";
    add(section, "rate.", [
      ...(desk
        ? [
            ["label", "Package name", "required"],
            ["hours", "Package hours", "hours"],
          ]
        : []),
      ["base", "Price per package (₹)", "money"],
      ["km", "Included km / package", "whole"],
      ["extra", "Extra km (₹)", "money"],
    ]);
    add(section, "", [
      ["deliveryFee", "Delivery fee (₹)", "money"],
      ["discountType", "Discount type", "select", ["Flat ₹", "Percent"]],
      ["discount", "Discount", "money"],
      ["discountReason", "Reason for discount (optional)", "area"],
    ]);
  }
  for (const phase of ["handover", "returned"]) {
    const g = phase === "handover" ? "Handover" : "Return";
    if (!b[phase]) continue;
    if (trip)
      add(g, phase + ".", [
        ["at", g + " time · IST", "datetime-local"],
        ["by", "Recorded by", "required"],
        ["odo", "Odometer (km)", "whole"],
        ["fuelRangeKm", "Fuel range (km)", "range"],
        ["accessories", "Accessories", "area"],
        ["damage", "Condition / damage", "area"],
        ["ack", "Acknowledgement", "required"],
        ...(phase === "handover"
          ? [
              ["licenceChecked", "Original licence checked", "check"],
              ["reference1", "Reference 1 · phone", "tel"],
              ["reference2", "Reference 2 · phone", "tel"],
              ["agreement", "Signed paper-file reference"],
            ]
          : [
              [
                "disposition",
                "Car after return",
                "select",
                ["Available", "Cleaning", "Maintenance"],
              ],
            ]),
      ]);
    if (phase === "returned" && (trip || finance))
      add(
        "Return charges",
        "returned.charges.",
        CHARGES.map((k) => [k, k + " (₹)", "money"]),
      );
  }
  if (b.custody && (trip || finance)) {
    if (trip)
      add("Physical security", "custody.", [
        ["bike", "Vehicle registration (optional)"],
        ["location", "Parking location"],
        ...(b.custody.year ? [["year", "Vehicle year", "whole"]] : []),
      ]);
    b.custody.items.forEach((item, i) => {
      const title = "Security " + (i + 1) + " · " + item.label;
      add(title, "custody.items." + i + ".", [
        ...(trip
          ? [
              ["label", "Item / description", "required"],
              ["receivedBy", "Received by", "required"],
              ["receivedAt", "Received · IST", "datetime-local"],
            ]
          : []),
        ...(role === "Owner"
          ? [["voided", "Item entered in error", "check"]]
          : []),
        ...(item.releasedAt
          ? [
              ["releasedAt", "Returned · IST", "datetime-local"],
              ["releasedBy", "Returned by", "required"],
              ["to", "Returned to", "required"],
            ]
          : []),
      ]);
    });
  }
  if (finance || desk)
    for (const ledger of ["payments", "deposits"]) {
      b[ledger].forEach((entry, i) => {
        if (
          !finance &&
          (entry.amount < 0 ||
            entry.method === "From deposit" ||
            (entry.type && entry.type !== "Collected"))
        )
          return;
        if (entry.method === "From deposit") return; // Mirrored from the deposit ledger.
        const title =
          (ledger === "payments" ? "Rental payment " : "Deposit ") +
          (i + 1) +
          " · " +
          (entry.type || entry.note || entry.method);
        add(title, ledger + "." + i + ".", [
          [
            "amount",
            entry.amount < 0 ? "Refund (negative ₹)" : "Amount (₹)",
            entry.amount < 0 ? "negative" : "money",
          ],
          ["method", "Payment method", "select", METHODS],
          ["at", "Time · IST", "datetime-local"],
          ["note", "Note"],
        ]);
      });
    }
  if (desk && !trip && b.handover)
    add("Handover", "handover.", [
      ["agreement", "Signed paper-file reference"],
    ]);
  const visible = (b.media || []).filter((m) =>
    role === "Accounts"
      ? m.kind === "Payment screenshot"
      : role === "Handover"
        ? m.kind !== "Payment screenshot"
        : true,
  );
  for (const [i, m] of visible.entries()) {
    if (m.removing) continue;
    const proof = m.kind === "Payment screenshot";
    if (proof ? desk || finance : desk || trip) {
      for (const [key, label, type] of [
        ["name", "File name", "required"],
        ["archived", "Mark as superseded", "check"],
      ]) {
        fields.push({
          group: "Files · " + (i + 1) + " · " + m.kind,
          path: "media." + m.id + "." + key,
          label,
          type,
          value: m[key] ?? "",
          set(value) {
            m[key] = value;
          },
        });
      }
    }
  }
  return fields;
}

export function changeLabel(path) {
  return path
    .split(".")
    .map(
      (key) =>
        ({
          bike: "Security vehicle registration",
          gear: "Accessories",
          customGear: "Other accessories",
          dl: "Driving licence",
          odo: "Odometer (km)",
          at: "Time",
          by: "Recorded by",
          base: "Package price",
          extra: "Extra km rate",
          km: "Included km",
          reference1: "Reference phone 1",
          reference2: "Reference phone 2",
        })[key] ||
        (/^\d+$/.test(key)
          ? "#" + (Number(key) + 1)
          : key
              .replace(/([a-z])([A-Z])/g, "$1 $2")
              .replace(/^./, (c) => c.toUpperCase())),
    )
    .join(" / ");
}
export function displayValue(value) {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return JSON.stringify(value);
  if (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d\d:\d\d:.*Z$/.test(value) &&
    Number.isFinite(Date.parse(value))
  )
    return (
      new Date(value).toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        dateStyle: "medium",
        timeStyle: "medium",
      }) + " IST"
    );
  return String(value);
}
export function differences(before, after, path = "", out = []) {
  if (before === after) return out;
  if (
    (before && typeof before === "object") ||
    (after && typeof after === "object")
  ) {
    const keys = new Set([
      ...Object.keys(before || {}),
      ...Object.keys(after || {}),
    ]);
    for (const k of keys) {
      if (k === "history" || k === "editedAt" || k === "editedBy") continue;
      const field = path ? path + "." + k : k;
      differences(before?.[k], after?.[k], field, out);
    }
  } else out.push({ path, before: before ?? null, after: after ?? null });
  return out;
}
export function relatedEdits(s, b) {
  return (s.edits || []).filter(
    (e) =>
      e.bookingId === b.id || (!e.bookingId && e.customerId === b.customerId),
  );
}
