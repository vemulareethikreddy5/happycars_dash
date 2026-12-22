"use client";
import React, { useState } from "react";
import { Plus, X, Bell, Pencil } from "lucide-react";
import {
  useDesk,
  Btn,
  Panel,
  Input,
  Area,
  Form,
  Check,
  Select,
  Facts,
  Empty,
} from "./core";
import {
  editableFields,
  relatedEdits,
  changeLabel,
  displayValue,
} from "../lib/corrections.mjs";
import {
  inIST,
  fromIST,
  fmt,
  bill,
  money,
  groupName,
  conflict,
  find,
  intervals,
  settings,
} from "../lib/fleet.mjs";
import { can } from "../lib/commands.mjs";

export function CustomSecurity({ items, setItems }) {
  return (
    <div className="hc-custom">
      {items.map((v, i) => (
        <div className="hc-file" key={i}>
          <Input
            label={"Custom deposit " + (i + 1)}
            value={v}
            placeholder="Gold chain, camera, laptop, serial number…"
            maxLength={200}
            onChange={(e) =>
              setItems(items.map((x, j) => (i === j ? e.target.value : x)))
            }
          />
          <Btn
            aria-label={"Remove deposit " + (i + 1)}
            onClick={() => setItems(items.filter((_, j) => j !== i))}
          >
            <X size={17} />
          </Btn>
        </div>
      ))}
      <Btn icon={Plus} onClick={() => setItems([...items, ""])}>
        Add custom deposit
      </Btn>
    </div>
  );
}
export function Overlap({ b }) {
  const { s, now } = useDesk();
  if (
    !["Reserved", "Ongoing"].includes(b.status) ||
    !b.start ||
    !b.end ||
    b.start >= b.end
  )
    return null;
  const clashes = intervals(s, b.carId, b.id, now).filter(
    (x) =>
      ["Reserved", "Ongoing"].includes(x.type) &&
      Date.parse(b.start) < x.end &&
      Date.parse(b.end) + (settings(s).bufferMinutes || 0) * 60000 > x.start,
  );
  if (!clashes.length) return null;
  const cars = s.cars
    .filter(
      (c) => c.id !== b.carId && !conflict(s, c.id, b.start, b.end, b.id, now),
    )
    .slice(0, 3)
    .map(groupName);
  return (
    <div className="notice warn hc-overlap" role="status">
      <b>Booking overlap · allowed</b>
      {clashes.map((x) => (
        <div key={x.id}>
          {x.label} · {fmt(x.start)} – {fmt(find(s.bookings, x.id)?.end)}
        </div>
      ))}
      {cars.length > 0 && <div>Also available · {cars.join(", ")}</div>}
    </div>
  );
}
export function startingPrices(b) {
  return {
    base: b.rate.base,
    km: b.rate.km,
    extra: b.rate.extra,
    discount: b.discount || 0,
    discountType: b.discountType || "Flat ₹",
    discountReason: b.discountReason || "",
  };
}
export function withPrices(b, p) {
  return {
    ...b,
    rate: { ...b.rate, base: +p.base, km: +p.km, extra: +p.extra },
    discount: +p.discount,
    discountType: p.discountType,
    discountReason: p.discountReason,
    flexibleDiscount: true,
  };
}
export function PriceFields({ value, onChange }) {
  function bind(k) {
    return {
      value: value[k],
      onChange: (e) => onChange({ ...value, [k]: e.target.value }),
    };
  }
  return (
    <>
      <h3>Price & discount</h3>
      <p>
        Applies to this booking only. Enter the revised discount for the whole
        trip.
      </p>
      <div className="form-grid">
        <Input
          label="Package price (₹)"
          type="number"
          min="0"
          step=".01"
          required
          {...bind("base")}
        />
        <Input
          label="Included km / package"
          type="number"
          min="0"
          required
          {...bind("km")}
        />
        <Input
          label="Extra km (₹)"
          type="number"
          min="0"
          step=".01"
          required
          {...bind("extra")}
        />
        <Select
          label="Discount type"
          options={["Flat ₹", "Percent"]}
          {...bind("discountType")}
        />
        <Input
          label="Discount"
          type="number"
          min="0"
          step=".01"
          {...bind("discount")}
        />
        <Input
          wide
          label="Reason for discount (optional)"
          {...bind("discountReason")}
        />
      </div>
    </>
  );
}
export function Extension({ b }) {
  const { save, close, notice } = useDesk();
  const [previous] = useState(() => startingPrices(b));
  const [end, setEnd] = useState(inIST(Date.parse(b.end) + 86400000)),
    [pricing, setPricing] = useState(previous);
  const draft = { ...withPrices(b, pricing), end: end ? fromIST(end) : b.end },
    q = bill(draft);
  return (
    <Form
      submit="Save extension"
      onSubmit={async () => {
        await save("extend", {
          bookingId: b.id,
          end: draft.end,
          pricing,
          previous,
        });
        close();
        notice("Extension saved · owner notified");
      }}
    >
      <Facts
        entries={[
          ["Current return", fmt(b.end)],
          ["Saved package", b.rate.label + " · " + money(b.rate.base)],
        ]}
      />
      <Input
        label="New return time · IST"
        type="datetime-local"
        value={end}
        onChange={(e) => setEnd(e.target.value)}
        min={inIST(Date.parse(b.end) + 60000)}
        required
      />
      <Overlap b={draft} />
      <PriceFields value={pricing} onChange={setPricing} />
      <section className="quote-box">
        <h4>Updated quote</h4>
        <Facts
          entries={[
            ["Packages", q.units],
            ["Included km", q.km],
            ["Rental total", money(q.total)],
            [
              q.due < 0 ? "Rental credit" : "Amount due",
              money(Math.abs(q.due)),
            ],
          ]}
        />
      </section>
    </Form>
  );
}

function EditEntry({ e, inbox = false }) {
  const { s, user, save, notice, go, open } = useDesk();
  const customer = find(s.customers, e.customerId),
    [busy, setBusy] = useState(false);
  async function read() {
    setBusy(true);
    try {
      await save("readEdit", { id: e.id });
      notice("Marked as reviewed");
    } catch (error) {
      notice(error.message);
    } finally {
      setBusy(false);
    }
  }
  function val(path, v) {
    if (path === "carId" && find(s.cars, v))
      return groupName(find(s.cars, v)) + " · " + v;
    if (path === "customerId" && find(s.customers, v))
      return find(s.customers, v).name + " · " + v;
    return displayValue(v);
  }
  return (
    <details className="hc-entry">
      <summary>
        {user.role === "Owner" && !e.readAt && (
          <span className="hc-unread">New</span>
        )}
        <strong>
          {e.bookingId || customer?.name} · {e.action}
        </strong>
        <small>
          {e.by} · {e.role} · {fmt(e.at)} · {e.changes.length} field
          {e.changes.length === 1 ? "" : "s"}
        </small>
      </summary>
      {e.reason && <p>{e.reason}</p>}
      {e.changes.map((ch) => (
        <div key={ch.path} className="hc-difference">
          <b>{changeLabel(ch.path)}</b>
          <span>
            <small>Before</small>
            {val(ch.path, ch.before)}
          </span>
          <span>
            <small>After</small>
            {val(ch.path, ch.after)}
          </span>
        </div>
      ))}
      <div className="actions">
        {inbox && (
          <Btn
            onClick={() =>
              e.bookingId
                ? go("booking/" + e.bookingId + "?tab=History")
                : open("customerDetail", { id: e.customerId })
            }
          >
            Open {e.bookingId ? "booking" : "customer"}
          </Btn>
        )}
        {user.role === "Owner" && !e.readAt && (
          <Btn kind="primary" disabled={busy} onClick={read}>
            Mark as reviewed
          </Btn>
        )}
        {e.readAt && (
          <small>
            Reviewed by {e.readBy} · {fmt(e.readAt)}
          </small>
        )}
      </div>
    </details>
  );
}
export function OwnerInbox() {
  const { user, s } = useDesk(),
    [all, setAll] = useState(false);
  if (user.role !== "Owner") return null;
  const edits = [...(s.edits || [])].reverse(),
    unread = edits.filter((e) => !e.readAt);
  if (!edits.length) return null;
  return (
    <Panel
      title={"Owner notifications · " + unread.length + " unread"}
      sub="Open a change to compare old and new details."
      className="hc-inbox"
      action={
        <Btn icon={Bell} onClick={() => setAll(!all)}>
          {all ? "Unread" : "All edits"}
        </Btn>
      }
    >
      {(all ? edits : unread).map((e) => (
        <EditEntry key={e.id} e={e} inbox />
      ))}
      {!all && !unread.length && (
        <p className="panel-padding">All changes reviewed.</p>
      )}
    </Panel>
  );
}
export function History({ b }) {
  const { s } = useDesk(),
    rows = relatedEdits(s, b).reverse();
  return (
    <Panel
      title="Edit history"
      sub="Includes updates to this customer’s shared record."
    >
      {rows.length ? (
        rows.map((e) => <EditEntry key={e.id} e={e} />)
      ) : (
        <Empty title="No edits recorded" />
      )}
    </Panel>
  );
}

function EditField({ f, raw, onChange }) {
  const props = {
    label: f.label,
    value: raw,
    onChange: (e) => onChange(e.target.value),
  };
  if (f.type === "check")
    return (
      <Check checked={!!raw} onChange={(e) => onChange(e.target.checked)}>
        {f.label}
      </Check>
    );
  if (f.type === "select") return <Select {...props} options={f.choices} />;
  if (f.type === "area") return <Area {...props} maxLength={2000} />;
  if (f.type === "datetime-local")
    return <Input {...props} type="datetime-local" />;
  if (["hours", "money", "whole", "range", "negative"].includes(f.type))
    return (
      <Input
        {...props}
        type="number"
        min={f.type === "negative" ? undefined : f.type === "hours" ? 1 : 0}
        max={f.type === "negative" ? 0 : undefined}
        step={["money", "negative"].includes(f.type) ? ".01" : "1"}
      />
    );
  return <Input {...props} type={f.type === "tel" ? "tel" : "text"} />;
}
export function BookingEditor({ b, focus }) {
  const { s, user, save, close, open, notice } = useDesk();
  const [initial] = useState(() => structuredClone(b)),
    [changed, setChanged] = useState({}),
    [extras, setExtras] = useState([]);
  const draft = structuredClone(initial),
    fields = editableFields(s, draft, user.role);
  const groups = [...new Set(fields.map((f) => f.group))];
  const changes = {},
    before = {};
  const rawFor = (f) =>
    f.type === "datetime-local" && f.value ? inIST(f.value) : f.value;
  for (const f of fields) {
    if (!(f.path in changed) || String(changed[f.path]) === String(rawFor(f)))
      continue;
    const raw = changed[f.path];
    let value = raw;
    if (f.type === "datetime-local" && raw) value = fromIST(raw);
    if (["hours", "money", "whole", "range", "negative"].includes(f.type))
      value = Number(raw);
    changes[f.path] = value;
    before[f.path] = f.value;
    f.set(value);
  }
  const q = bill(draft);
  const stale =
    initial.id !== b.id || JSON.stringify(initial) !== JSON.stringify(b);
  return (
    <Form
      submit="Save & notify owner"
      disabled={stale}
      onSubmit={async (p) => {
        for (const f of fields)
          if (
            f.path in changed &&
            [
              "datetime-local",
              "required",
              "hours",
              "whole",
              "range",
              "money",
              "negative",
            ].includes(f.type) &&
            String(changed[f.path]).trim() === ""
          )
            throw Error("Enter " + f.label + " or restore its original value.");
        await save("correct", {
          bookingId: initial.id,
          changes,
          before,
          customItems: extras,
          reason: p.reason,
        });
        close();
        notice("Changes saved · owner notified");
      }}
      beforeFooter={
        <div className="hc-total">
          Updated total <b>{money(q.total)}</b> · {q.due < 0 ? "Credit" : "Due"}{" "}
          <b>{money(Math.abs(q.due))}</b>
        </div>
      }
    >
      <div className="notice">
        Your name, edit time and previous values are saved. The owner receives a
        notification.
      </div>
      {stale && (
        <p className="form-error" role="alert">
          This booking changed elsewhere. Reopen it to review the new details
          before editing.
        </p>
      )}
      {can(user.role, "customer") && (
        <Btn
          icon={Pencil}
          disabled={!!Object.keys(changes).length || !!extras.length}
          onClick={() => open("customer", { id: initial.customerId })}
        >
          Edit customer & documents
        </Btn>
      )}
      <Overlap b={draft} />
      {groups.map((g) => (
        <details
          key={g}
          className="inline-details hc-edit"
          open={g === (focus || groups[0])}
        >
          <summary>{g}</summary>
          <div className="form-grid">
            {fields
              .filter((f) => f.group === g)
              .map((f) => (
                <EditField
                  key={f.path}
                  f={f}
                  raw={changed[f.path] ?? rawFor(f)}
                  onChange={(v) => setChanged({ ...changed, [f.path]: v })}
                />
              ))}
          </div>
          {g === "Physical security" && (
            <CustomSecurity items={extras} setItems={setExtras} />
          )}
        </details>
      ))}
      <Area
        label={
          Object.entries(changes).some(([k, v]) => k.endsWith(".voided") && v)
            ? "Reason for removing this item"
            : "Reason for correction (optional)"
        }
        name="reason"
        maxLength={300}
      />
    </Form>
  );
}
