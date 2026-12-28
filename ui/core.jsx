"use client";
import React, {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  X,
  Inbox,
  ChevronRight,
  Check as CheckIcon,
  LoaderCircle,
  Printer,
  MapPin,
} from "lucide-react";
import {
  pendingRequest,
  clearRequest,
  privateJSON,
} from "../lib/client-requests.mjs";
import {
  money,
  fmt,
  groupName,
  carOf,
  customerOf,
  displayStatus,
  bill,
} from "../lib/fleet.mjs";
export const Context = createContext(null);
export const useDesk = () => useContext(Context);
export function Brand() {
  return (
    <span className="brand">
      <img src="/favicon.svg" alt="" />
      <span>
        <b>
          Happy<span>Cars</span>
        </b>
        <small>HYDERABAD</small>
      </span>
    </span>
  );
}
export function Pill({ children, tone }) {
  const tones = {
    Available: "green",
    Completed: "green",
    Verified: "green",
    Released: "green",
    Active: "green",
    Reserved: "blue",
    "On trip": "amber",
    Ongoing: "amber",
    Cleaning: "blue",
    Overdue: "red",
    "Late return": "red",
    Urgent: "red",
    Maintenance: "purple",
    Review: "amber",
    Held: "amber",
    Cancelled: "grey",
    Inactive: "grey",
    Draft: "grey",
    Closed: "green",
  };
  return (
    <span className={"pill " + (tone || tones[children] || "grey")}>
      <i />
      {children}
    </span>
  );
}
export function Btn({
  children,
  kind = "secondary",
  icon: Icon,
  className = "",
  type = "button",
  ...props
}) {
  return (
    <button type={type} className={"btn " + kind + " " + className} {...props}>
      {Icon && <Icon size={16} strokeWidth={2} />} {children}
    </button>
  );
}
export function Panel({ title, action, children, className = "", sub }) {
  return (
    <section className={"panel " + className}>
      {title && (
        <div className="panel-head">
          <div>
            <h3>{title}</h3>
            {sub && <small>{sub}</small>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Empty({ title = "No records in this view", detail, children }) {
  return (
    <div className="empty">
      <Inbox size={23} />
      <b>{title}</b>
      {detail && <p>{detail}</p>}
      {children}
    </div>
  );
}
export function PageTitle({ title, detail, action }) {
  return (
    <div className="page-title">
      <div>
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
      </div>
      {action}
    </div>
  );
}
export function Field({ label, children, wide = false, hint }) {
  return (
    <label className={"field " + (wide ? "wide" : "")}>
      <span>{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}
export function Input({ label, name, wide, hint, ...props }) {
  return (
    <Field label={label} wide={wide} hint={hint}>
      <input name={name} {...props} />
    </Field>
  );
}
export function Select({ label, name, options, wide, children, ...props }) {
  return (
    <Field label={label} wide={wide}>
      <select name={name} {...props}>
        {children ||
          options.map((v) =>
            typeof v === "string" ? (
              <option key={v}>{v}</option>
            ) : (
              <option key={v.value} value={v.value}>
                {v.label}
              </option>
            ),
          )}
      </select>
    </Field>
  );
}
export function Area({ label, name, wide = true, ...props }) {
  return (
    <Field label={label} wide={wide}>
      <textarea name={name} rows={2} {...props} />
    </Field>
  );
}
export function Check({ children, ...props }) {
  return (
    <label className="check">
      <input type="checkbox" {...props} />
      <span>{children}</span>
    </label>
  );
}
export function Facts({ entries }) {
  return (
    <dl className="facts">
      {entries.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
export function Drawer({ title, sub, children, onClose, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const prior = document.activeElement,
      old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    const handle = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const nodes = Array.from(
          ref.current?.querySelectorAll(
            "button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href]",
          ) || [],
        ).filter((x) => x.offsetParent !== null);
        if (!nodes.length) return;
        if (e.shiftKey && document.activeElement === nodes[0]) {
          e.preventDefault();
          nodes.at(-1).focus();
        } else if (!e.shiftKey && document.activeElement === nodes.at(-1)) {
          e.preventDefault();
          nodes[0].focus();
        }
      }
    };
    document.addEventListener("keydown", handle);
    return () => {
      document.body.style.overflow = old;
      document.removeEventListener("keydown", handle);
      if (prior?.isConnected) prior.focus();
    };
  }, []);
  return (
    <div
      className="overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={"drawer " + (wide ? "large" : "")}
      >
        <header>
          <div>
            {sub && <small>{sub}</small>}
            <h2>{title}</h2>
          </div>
          <button
            className="iconbtn"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={21} />
          </button>
        </header>
        {children}
      </section>
    </div>
  );
}
export function Form({
  onSubmit,
  children,
  submit = "Save changes",
  beforeFooter,
  disabled = false,
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const desk = useDesk();
  async function clearPreviousSave() {
    setBusy(true);
    try {
      const p = await pendingRequest(desk.requestScope);
      if (!p?.token) {
        setError("");
        return;
      }
      const out = await privateJSON(
        "/api/receipts?" +
          new URLSearchParams({ space: desk.space, reference: p.token }),
      );
      if (out.status === "unconfirmed") {
        await privateJSON("/api/receipts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ space: desk.space, reference: p.token }),
        });
      }
      await clearRequest(desk.requestScope, p.token);
      await desk.sync();
      setError("");
      desk.notice("Previous save resolved · you can save now");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="drawer-form"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        const f = new FormData(e.currentTarget);
        setBusy(true);
        setError("");
        try {
          await onSubmit(Object.fromEntries(f), f);
        } catch (err) {
          setError(err.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="form-content">{children}</div>
      <footer>
        {beforeFooter}
        {error && (
          <p role="alert" className="form-error">
            {error}
            {error.includes("previous save") && (
              <>
                {" "}
                <button
                  type="button"
                  className="text-btn"
                  disabled={busy}
                  onClick={clearPreviousSave}
                >
                  Clear previous save
                </button>
              </>
            )}
          </p>
        )}
        <div className="actions">
          <Btn onClick={desk.close}>Cancel</Btn>
          <Btn
            type="submit"
            kind="primary"
            disabled={busy || disabled}
            icon={busy ? LoaderCircle : CheckIcon}
          >
            {busy ? "Saving…" : submit}
          </Btn>
        </div>
      </footer>
    </form>
  );
}
export function BookingTable({
  rows,
  compact = false,
  empty = "No bookings found",
}) {
  const { s, go, now } = useDesk();
  if (!rows.length) return <Empty title={empty} />;
  return (
    <div className="tablewrap">
      <table className={"table bookings-table " + (compact ? "compact" : "")}>
        <thead>
          <tr>
            <th>Booking</th>
            <th>Vehicle</th>
            <th>Pickup</th>
            <th>Status</th>
            <th className="right">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((b) => (
            <tr key={b.id} onClick={() => go("booking/" + b.id)}>
              <td>
                <a
                  href={"#booking/" + b.id}
                  onClick={(e) => e.stopPropagation()}
                  className="idlink"
                >
                  {b.id}
                </a>
                <small>{customerOf(s, b)?.name}</small>
              </td>
              <td>
                <b>{groupName(carOf(s, b))}</b>
              </td>
              <td>{fmt(b.start)}</td>
              <td>
                <Pill>{displayStatus(b, now)}</Pill>
              </td>
              <td className="right tabular">{money(bill(b).total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Line({ title, detail, right, onClick }) {
  const El = onClick ? "button" : "div";
  return (
    <El className="line" onClick={onClick}>
      <span>
        <b>{title}</b>
        {detail && <small>{detail}</small>}
      </span>
      <span className="line-end">
        {right}
        {onClick && <ChevronRight size={16} />}
      </span>
    </El>
  );
}
export function inForm(f, key) {
  return f.get(key) === "on";
}
export function printArea(id) {
  document.body.dataset.print = id;
  window.print();
  delete document.body.dataset.print;
}
export function PrintButton({ area, children = "Print" }) {
  return (
    <Btn icon={Printer} onClick={() => printArea(area)}>
      {children}
    </Btn>
  );
}
export function Location() {
  return (
    <span className="location">
      <MapPin size={15} /> Madhapur
    </span>
  );
}
