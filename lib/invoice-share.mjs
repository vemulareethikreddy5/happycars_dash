import { bill, fmt, money, groupName } from "./fleet.mjs";
export function invoiceData(b, car, customer) {
  const q = bill(b);
  const meta = [
    ["Customer", customer.name],
    ["Vehicle", groupName(car) + (car.plate ? " · " + car.plate : "")],
    ["Pickup", fmt(b.handover?.at || b.start)],
    ["Return", fmt(b.returned?.at || b.end)],
  ];
  const lines = [
    ["Base rental · " + q.units + " × " + b.rate.label, money(q.rent)],
  ];
  if (q.discount) lines.push(["Rent discount", "− " + money(q.discount)]);
  lines.push(
    ["Included distance", q.km + " km"],
    ["Distance driven", q.distance + " km"],
    [
      "Excess · " + q.excess + " km × " + money(b.rate.extra),
      money(q.excessFee),
    ],
  );
  if (q.delivery) lines.push(["Doorstep delivery", money(q.delivery)]);
  for (const [label, amount] of Object.entries(b.returned?.charges || {}))
    if (amount > 0) lines.push([label, money(amount)]);
  lines.push(
    ["Invoice total", money(q.total)],
    ["Rental payments received", "− " + money(q.paid)],
    [q.due < 0 ? "Rental credit" : "Balance due", money(Math.abs(q.due))],
  );
  return {
    id: b.id,
    meta,
    lines,
    security: money(q.deposit),
  };
}
export function invoiceText(doc) {
  return [
    "Happy Cars Hyderabad · Rental invoice " + doc.id,
    ...doc.meta.map((x) => x.join(" · ")),
    "",
    ...doc.lines.map((x) => x.join(" · ")),
    "Refundable cash security held separately · " + doc.security,
  ].join("\n");
}
