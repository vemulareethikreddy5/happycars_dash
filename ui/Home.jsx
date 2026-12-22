"use client";
import React, { useState } from "react";
import {
  CalendarDays,
  Wallet,
  TrendingUp,
  HandCoins,
  KeyRound,
  CarFront,
  Route,
  CalendarCheck,
  CornerDownLeft,
  ClockAlert,
  CalendarX2,
  CheckCheck,
  ChevronRight,
  CalendarRange,
  Download,
} from "lucide-react";
import {
  useDesk,
  Panel,
  Btn,
  BookingTable,
  Line,
  Empty,
  PageTitle,
  Input,
  Pill,
} from "./core";
import {
  money,
  fmt,
  groupName,
  carOf,
  customerOf,
  metrics,
  rangeFor,
  dateKey,
  displayStatus,
  retained,
} from "../lib/fleet.mjs";
const chartLabels = [
  "Reserved",
  "Ongoing",
  "Completed",
  "Cancelled",
  "Late return",
];
const chartColors = ["#6597e7", "#efb82c", "#229a69", "#b6bbc3", "#e2685c"];
export function useMetrics() {
  const { s, period, custom, now } = useDesk();
  return metrics(s, rangeFor(period, custom, now), now);
}
export function PeriodBar({ title = "Financial overview" }) {
  const { period, setPeriod, custom, setCustom, now } = useDesk();
  const [show, setShow] = useState(false),
    [error, setError] = useState("");
  return (
    <div className="period-wrap">
      <div className="section-heading">
        <h2>{title}</h2>
        <div className="segmented">
          {["Today", "This month", "Custom range"].map((o) => (
            <button
              className={period === o ? "active" : ""}
              key={o}
              onClick={() => {
                if (o === "Custom range") setShow(!show);
                else {
                  setShow(false);
                  setPeriod(o);
                }
              }}
            >
              {o === "Custom range" && <CalendarRange size={13} />} {o}
            </button>
          ))}
        </div>
      </div>
      {show && (
        <form
          className="custom-range"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            if (f.get("from") > f.get("to")) {
              setError("The end date must follow the start date.");
              return;
            }
            setCustom({ from: f.get("from"), to: f.get("to") });
            setPeriod("Custom range");
            setError("");
            setShow(false);
          }}
        >
          <Input
            type="date"
            label="From"
            name="from"
            defaultValue={custom.from || dateKey(now)}
            required
          />
          <Input
            type="date"
            label="To"
            name="to"
            defaultValue={custom.to || dateKey(now)}
            required
          />
          <Btn type="submit" kind="dark">
            Apply range
          </Btn>
          {error && <small>{error}</small>}
        </form>
      )}
      {period === "Custom range" && !show && (
        <small className="range-caption">
          {custom.from} to {custom.to}
        </small>
      )}
    </div>
  );
}
function Stat({ label, value, icon: Icon, tint, note, onClick }) {
  return (
    <button className="stat" onClick={onClick}>
      <span className="stat-top">
        <span className={"square-icon " + tint}>
          <Icon size={19} />
        </span>
        <ChevronRight size={14} className="faint" />
      </span>
      <span className="stat-label">{label}</span>
      <strong>{value}</strong>
      <small>{note}</small>
    </button>
  );
}
export function Home() {
  const { s, go, now } = useDesk(),
    m = useMetrics();
  const fleet = [
    ["Total vehicles", s.cars.length, CarFront, "cars", "neutral"],
    [
      "Available vehicles",
      m.available.length,
      CheckCheck,
      "cars?status=Available",
      "green",
    ],
    ["Vehicles on trip", m.trips.length, Route, "bookings?set=trips", "blue"],
    [
      "Today’s bookings",
      m.todayBookings.length,
      CalendarCheck,
      "bookings?set=todayBookings",
      "neutral",
    ],
    [
      "Today’s returns",
      m.todayReturns.length,
      CornerDownLeft,
      "bookings?set=todayReturns",
      "neutral",
    ],
    [
      "Overdue returns",
      m.overdue.length,
      ClockAlert,
      "bookings?set=overdue",
      "red",
    ],
    [
      "Missed pickups",
      m.missed.length,
      CalendarX2,
      "bookings?set=missed",
      "amber",
    ],
  ];
  const counts = chartLabels.map(
    (k) => m.current.filter((b) => displayStatus(b, now) === k).length,
  );
  let offset = 0;
  const conic = counts
    .map((n, i) => {
      const lo = offset;
      offset += m.current.length ? (n / m.current.length) * 100 : 0;
      return chartColors[i] + " " + lo + "% " + offset + "%";
    })
    .join(", ");
  const rec = [...s.bookings]
    .sort((a, b) => b.created.localeCompare(a.created))
    .slice(0, 5);
  const upcoming = m.upcoming
    .filter((b) => Date.parse(b.start) >= now)
    .slice(0, 4);
  const returns = m.trips
    .slice()
    .sort((a, b) => a.end.localeCompare(b.end))
    .slice(0, 4);
  return (
    <>
      <section className="hero">
        <div className="hero-track" aria-hidden="true" />
        <div className="hero-copy">
          <div className="hero-kicker">
            <i /> Fleet operations
          </div>
          <h1>
            <span className="desktop-prefix">Fleet </span>dashboard
          </h1>
          <p>
            <CalendarDays size={16} />
            {fmt(now, "long")}
          </p>
        </div>
        <img
          className="hero-car"
          src="/assets/fortuner.webp"
          alt="Black Toyota Fortuner"
        />
      </section>
      <PeriodBar />
      <div className="kpi-grid">
        <Stat
          label="Rental collections"
          value={money(m.collection)}
          icon={Wallet}
          tint="mint"
          note={m.receipts.length + " rental receipts"}
          onClick={() => go("report/collections")}
        />
        <Stat
          label="Net profit"
          value={money(m.profit)}
          icon={TrendingUp}
          tint="lilac"
          note="After partner share and costs"
          onClick={() => go("report/profit")}
        />
        <Stat
          label="Owner payouts"
          value={money(m.payoutAmount)}
          icon={HandCoins}
          tint="honey"
          note={
            m.payouts.length +
            " settled payment" +
            (m.payouts.length === 1 ? "" : "s")
          }
          onClick={() => go("report/payouts")}
        />
        <Stat
          label="Active bookings"
          value={m.trips.length}
          icon={KeyRound}
          tint="sky"
          note="Cars currently checked out"
          onClick={() => go("bookings?set=trips")}
        />
      </div>
      <div className="dashboard-panels">
        <Panel
          title="Fleet & today"
          action={
            <button className="text-btn" onClick={() => go("availability")}>
              <CalendarDays size={14} /> Calendar
            </button>
          }
        >
          <div className="fleet-stats">
            {fleet.map(([label, n, Icon, path, tone]) => (
              <button
                className={"fleet-stat " + tone}
                key={label}
                onClick={() => go(path)}
              >
                <span className="fleet-stat-line">
                  <Icon size={17} />
                  <b>{n}</b>
                </span>
                <span>{label}</span>
              </button>
            ))}
          </div>
        </Panel>
        <Panel title="Bookings by status">
          <div className="distribution">
            <button
              className="donut"
              aria-label={"See all " + m.current.length + " bookings in period"}
              onClick={() => go("bookings?set=period")}
              style={{
                background: m.current.length
                  ? "conic-gradient(" + conic + ")"
                  : "#e7e9ed",
              }}
            >
              <span>
                <b>{m.current.length}</b>
                <small>Bookings</small>
              </span>
            </button>
            <div className="legend">
              {chartLabels.map((label, i) => (
                <button
                  onClick={() =>
                    go(
                      "bookings?set=period&status=" + encodeURIComponent(label),
                    )
                  }
                  key={label}
                >
                  <i style={{ background: chartColors[i] }} />
                  <span>{label}</span>
                  <b>{counts[i]}</b>
                </button>
              ))}
            </div>
          </div>
        </Panel>
      </div>
      <Panel
        title="Recent bookings"
        className="recent"
        action={
          <button className="text-btn" onClick={() => go("bookings")}>
            View all <ChevronRight size={14} />
          </button>
        }
      >
        <BookingTable rows={rec} compact />
      </Panel>
      <div className="two-panels">
        <Panel
          title="Upcoming reservations"
          action={
            <button
              className="text-btn"
              onClick={() => go("bookings?status=Reserved")}
            >
              View all
            </button>
          }
        >
          {upcoming.length ? (
            upcoming.map((b) => (
              <Line
                key={b.id}
                title={groupName(carOf(s, b))}
                detail={b.id + " · " + customerOf(s, b).name}
                right={fmt(b.start)}
                onClick={() => go("booking/" + b.id)}
              />
            ))
          ) : (
            <Empty title="No upcoming reservations" />
          )}
        </Panel>
        <Panel
          title="Vehicles due for return"
          action={
            <button
              className="text-btn"
              onClick={() => go("bookings?set=trips")}
            >
              View trips
            </button>
          }
        >
          {returns.length ? (
            returns.map((b) => (
              <Line
                key={b.id}
                title={groupName(carOf(s, b))}
                detail={b.id + " · " + fmt(b.end)}
                right={<Pill>{displayStatus(b, now)}</Pill>}
                onClick={() => go("booking/" + b.id)}
              />
            ))
          ) : (
            <Empty title="No vehicles due back" />
          )}
        </Panel>
      </div>
    </>
  );
}
export function exportCsv(name, rows) {
  const body =
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((v) => {
            const s = String(v ?? "");
            return (
              '"' +
              (/^[=+@\-\t\r]/.test(s) ? "'" : "") +
              s.replace(/"/g, '""') +
              '"'
            );
          })
          .join(","),
      )
      .join("\r\n");
  const url = URL.createObjectURL(
    new Blob([body], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name + ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
export function Report() {
  const { s, route, go } = useDesk(),
    m = useMetrics(),
    kind = route.id;
  let rows = [],
    value = 0,
    title = "";
  if (kind === "profit") {
    title = "Net profit";
    value = m.profit;
    rows = m.completed
      .map((b) => ({
        name: b.id,
        desc: groupName(carOf(s, b)),
        at: b.returned.at,
        amount: retained(b),
        link: "booking/" + b.id,
      }))
      .concat(
        m.costs.map((x) => ({
          name: x.category,
          desc: x.note,
          at: x.at,
          amount: -x.amount,
          link: "car/" + x.carId,
        })),
      );
  } else if (kind === "payouts") {
    title = "Owner payouts";
    value = m.payoutAmount;
    rows = m.payouts.map((p) => ({
      name: s.owners.find((o) => o.id === p.ownerId)?.name || "Partner",
      desc: p.method,
      at: p.at,
      amount: p.amount,
      link: "partner/" + p.ownerId,
    }));
  } else {
    title = "Rental collections";
    value = m.collection;
    rows = m.receipts.map((p) => ({
      name: p.bookingId,
      desc: p.method + " · " + p.note,
      at: p.at,
      amount: p.amount,
      link: "booking/" + p.bookingId,
    }));
  }
  return (
    <>
      <PageTitle
        title={title}
        action={
          <Btn
            icon={Download}
            onClick={() =>
              exportCsv(title, [
                ["Record", "Details", "Date", "Amount (INR)"],
                ...rows.map((x) => [x.name, x.desc, fmt(x.at), x.amount]),
              ])
            }
          >
            Export CSV
          </Btn>
        }
      />
      <PeriodBar title="Reporting period" />
      <div className="metric-banner">
        <span>{title}</span>
        <strong>{money(value)}</strong>
        <small>{rows.length} entries for this period</small>
      </div>
      <Panel title="Ledger entries">
        {rows.length ? (
          rows
            .sort((a, b) => b.at.localeCompare(a.at))
            .map((x, i) => (
              <Line
                key={i}
                title={x.name}
                detail={x.desc + " · " + fmt(x.at)}
                right={money(x.amount)}
                onClick={() => go(x.link)}
              />
            ))
        ) : (
          <Empty />
        )}
      </Panel>
    </>
  );
}
