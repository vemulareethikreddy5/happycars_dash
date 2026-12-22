"use client";
import React, { useEffect, useState } from "react";
import {
  Search,
  Plus,
  CalendarRange,
  CarFront,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Satellite,
} from "lucide-react";
import {
  useDesk,
  Btn,
  Panel,
  Pill,
  PageTitle,
  Empty,
  Input,
  Facts,
  BookingTable,
  Line,
  Check as Tick,
} from "./core";
import { useMetrics } from "./Home";
import {
  DAY,
  HOUR,
  find,
  groupName,
  carOf,
  customerOf,
  displayStatus,
  carStatus,
  money,
  fmt,
  inIST,
  fromIST,
  dateKey,
  conflict,
  nextFree,
  availableRates,
  price,
  settings,
} from "../lib/fleet.mjs";
import { can } from "../lib/commands.mjs";
export function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="search">
      <Search size={17} />
      <input
        type="search"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
export function Bookings() {
  const { s, user, route, go, open, now } = useDesk(),
    m = useMetrics();
  const [query, setQ] = useState(""),
    [status, setStatus] = useState(route.params.status || "All statuses");
  useEffect(() => {
    setStatus(route.params.status || "All statuses");
    setQ("");
  }, [route.params.status, route.params.set]);
  const sets = {
    trips: m.trips,
    todayBookings: m.todayBookings,
    todayReturns: m.todayReturns,
    overdue: m.overdue,
    missed: m.missed,
    period: m.current,
  };
  const labels = {
    trips: "Active trips",
    todayBookings: "Today’s bookings",
    todayReturns: "Today’s returns",
    overdue: "Overdue returns",
    missed: "Missed pickups",
    period: "Selected reporting period",
  };
  const rows = (sets[route.params.set] || s.bookings)
    .filter(
      (b) =>
        (status === "All statuses" || displayStatus(b, now) === status) &&
        (!query ||
          (
            b.id +
            " " +
            groupName(carOf(s, b)) +
            " " +
            carOf(s, b).plate +
            " " +
            customerOf(s, b).name +
            " " +
            customerOf(s, b).phone
          )
            .toLowerCase()
            .includes(query.toLowerCase())),
    )
    .sort((a, b) => b.created.localeCompare(a.created));
  return (
    <>
      <PageTitle
        title="Bookings"
        detail={
          labels[route.params.set] || "Reservations, active trips and returns"
        }
        action={
          can(user.role, "reserve") && (
            <Btn kind="primary" icon={Plus} onClick={() => open("newBooking")}>
              New booking
            </Btn>
          )
        }
      />
      <div className="toolbar">
        <SearchBox
          placeholder="Search booking, customer or car"
          value={query}
          onChange={setQ}
        />
        <select
          aria-label="Booking status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {[
            "All statuses",
            "Reserved",
            "Ongoing",
            "Late return",
            "Completed",
            "Cancelled",
          ].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        {route.params.set && (
          <Btn onClick={() => go("bookings")}>Clear view</Btn>
        )}
        <span className="count">{rows.length} bookings</span>
      </div>
      <Panel>
        <BookingTable rows={rows} />
      </Panel>
    </>
  );
}
export function Fleet() {
  const { s, space, user, now, route, go, open } = useDesk();
  const [query, setQ] = useState(""),
    [status, setStatus] = useState(route.params.status || "All statuses");
  useEffect(
    () => setStatus(route.params.status || "All statuses"),
    [route.params.status],
  );
  const rows = s.cars.filter(
    (c) =>
      (status === "All statuses" || carStatus(s, c, now) === status) &&
      (
        groupName(c) +
        " " +
        c.plate +
        " " +
        c.category +
        " " +
        (find(s.owners, c.partner?.ownerId)?.name || "") +
        " " +
        s.bookings
          .filter((b) => b.carId === c.id && b.status === "Ongoing")
          .map((b) => customerOf(s, b).name)
          .join(" ")
      )
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <>
      <PageTitle
        title="Cars"
        detail={s.cars.length + " fleet vehicles · Madhapur"}
        action={
          user.role === "Owner" && (
            <Btn kind="primary" icon={Plus} onClick={() => open("car")}>
              Add vehicle
            </Btn>
          )
        }
      />
      <div className="toolbar">
        <SearchBox
          value={query}
          onChange={setQ}
          placeholder="Search car, plate, owner or renter"
        />
        <select
          aria-label="Vehicle status"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {[
            "All statuses",
            "Available",
            "On trip",
            "Overdue",
            "Reserved",
            "Cleaning",
            "Maintenance",
            "Inactive",
            "Blocked",
          ].map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        <Btn icon={CalendarRange} onClick={() => go("availability")}>
          Calendar
        </Btn>
      </div>
      <div className="car-grid">
        {rows.map((c) => {
          const rates = availableRates(c, space),
            r = rates.find((x) => x.hours === 24) || rates[0];
          return (
            <button
              className="car-card"
              key={c.id}
              onClick={() => go("car/" + c.id)}
            >
              <div className="car-card-top">
                <span className="car-icon">
                  <CarFront size={21} />
                </span>
                <Pill>{carStatus(s, c, now)}</Pill>
              </div>
              <h3>{c.name}</h3>
              <p>
                {[c.variant, c.category, c.transmission]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="car-ident">
                <span className="plate">{c.plate || "Plate pending"}</span>
                <span>{c.seats} seats</span>
              </div>
              <div className="car-card-foot">
                <span>
                  {r
                    ? money(r.base) + " / " + r.hours + "h"
                    : "Rate approval needed"}
                </span>
                <ChevronRight size={16} />
              </div>
            </button>
          );
        })}
      </div>
      {!rows.length && <Empty title="No matching vehicles" />}
    </>
  );
}
function Timeline({ only }) {
  const { s, now, go, open } = useDesk();
  const [date, setDate] = useState(dateKey(now)),
    [mode, setMode] = useState("Week");
  const start = Date.parse(date + "T00:00:00+05:30"),
    length = mode === "Week" ? 7 * DAY : DAY,
    end = start + length,
    n = mode === "Week" ? 7 : 8;
  const rows = only ? [only] : s.cars;
  return (
    <Panel
      title={only ? "Vehicle calendar" : "Fleet calendar"}
      action={
        <div className="segmented small">
          {["Day", "Week"].map((v) => (
            <button
              key={v}
              onClick={() => setMode(v)}
              className={v === mode ? "active" : ""}
            >
              {v}
            </button>
          ))}
        </div>
      }
    >
      <div className="calendar-tools">
        <div className="actions">
          <button
            className="iconbtn"
            aria-label="Previous period"
            onClick={() => setDate(dateKey(start - length))}
          >
            <ChevronLeft size={16} />
          </button>
          <input
            type="date"
            aria-label="Calendar date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
          <button
            className="iconbtn"
            aria-label="Next period"
            onClick={() => setDate(dateKey(start + length))}
          >
            <ChevronRight size={16} />
          </button>
          <button className="text-btn" onClick={() => setDate(dateKey(now))}>
            Today
          </button>
        </div>
        <small>Hyderabad time</small>
      </div>
      <div className="timeline-scroll">
        <div className={"timeline " + (only ? "one" : "")}>
          <div className="time-row">
            <b>Vehicle</b>
            <div className="time-head">
              {Array.from({ length: n }, (_, i) => (
                <span key={i}>
                  {mode === "Week"
                    ? new Intl.DateTimeFormat("en-IN", {
                        timeZone: "Asia/Kolkata",
                        weekday: "short",
                        day: "numeric",
                      }).format(start + i * DAY)
                    : fmt(start + i * 3 * HOUR, "time")}
                </span>
              ))}
            </div>
          </div>
          {rows.map((c) => {
            const events = s.bookings
              .filter((b) => b.carId === c.id && b.status !== "Cancelled")
              .map((b) => ({
                key: b.id,
                label: b.id,
                from: Date.parse(b.handover?.at || b.start),
                to:
                  b.status === "Ongoing"
                    ? Math.max(now, Date.parse(b.end))
                    : Date.parse(b.returned?.at || b.end),
                tone: displayStatus(b, now),
                click: () => go("booking/" + b.id),
              }))
              .concat(
                s.blocks
                  .filter((x) => x.carId === c.id && !x.closed)
                  .map((x) => ({
                    key: x.id,
                    label: x.type,
                    from: Date.parse(x.start),
                    to: Date.parse(x.end),
                    tone: x.type,
                    click: () => go("car/" + c.id),
                  })),
              );
            return (
              <div className="time-row" key={c.id}>
                <button className="time-car" onClick={() => go("car/" + c.id)}>
                  {groupName(c)}
                </button>
                <div className="time-track" style={{ "--columns": n }}>
                  {c.state !== "Available" && (
                    <small className="track-state">{c.state}</small>
                  )}
                  {events
                    .filter((e) => e.from < end && e.to > start)
                    .map((e) => {
                      const l = Math.max(0, ((e.from - start) / length) * 100),
                        r = Math.min(100, ((e.to - start) / length) * 100);
                      return (
                        <button
                          key={e.key}
                          className={
                            "event " + e.tone.toLowerCase().replace(" ", "-")
                          }
                          style={{
                            left: l + "%",
                            width: Math.max(0.8, r - l) + "%",
                          }}
                          title={
                            e.label + " · " + fmt(e.from) + " – " + fmt(e.to)
                          }
                          onClick={e.click}
                        >
                          {e.label}
                        </button>
                      );
                    })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Panel>
  );
}
export function Availability() {
  const { s, space, now, user, open } = useDesk();
  const [start, setStart] = useState(inIST(Math.ceil(now / 900000) * 900000)),
    [end, setEnd] = useState(inIST(Math.ceil(now / 900000) * 900000 + DAY)),
    [only, setOnly] = useState(false),
    [q, setQ] = useState(""),
    [ids, setIds] = useState([]);
  const from = start && fromIST(start),
    to = end && fromIST(end),
    valid = from && to && to > from;
  const cars = s.cars
    .filter((c) => groupName(c).toLowerCase().includes(q.toLowerCase()))
    .map((c) => ({
      c,
      issue: valid && conflict(s, c.id, from, to, "", now),
      next: valid && nextFree(s, c, from, to, now),
    }))
    .filter((x) => !only || !x.issue)
    .sort((a, b) => Number(!!a.issue) - Number(!!b.issue));
  const compare = s.cars.filter((c) => ids.includes(c.id));
  return (
    <>
      <PageTitle
        title="Availability"
        detail="Check an exact car and time slot before quoting."
      />
      <Panel title="Check a rental period">
        <div className="panel-padding">
          <div className="time-query">
            <Input
              type="datetime-local"
              label="Pickup · IST"
              value={start}
              onChange={(e) => setStart(e.target.value)}
            />
            <Input
              type="datetime-local"
              label="Return · IST"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
            />
            <Tick checked={only} onChange={(e) => setOnly(e.target.checked)}>
              Available only
            </Tick>
          </div>
          {!valid && (
            <p className="form-error">Choose a return time after pickup.</p>
          )}
        </div>
      </Panel>
      <div className="toolbar">
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder="Find a model or variant"
        />
        <span className="count">
          {valid ? cars.filter((x) => !x.issue).length : 0} available in this
          view
        </span>
      </div>
      {valid && (
        <Panel>
          <div className="tablewrap">
            <table className="table avail-table">
              <thead>
                <tr>
                  <th>Compare</th>
                  <th>Vehicle</th>
                  <th>Requested slot</th>
                  <th>Next free pickup</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {cars.map(({ c, issue, next }) => (
                  <tr key={c.id}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={"Compare " + groupName(c)}
                        checked={ids.includes(c.id)}
                        disabled={!ids.includes(c.id) && ids.length >= 3}
                        onChange={(e) =>
                          setIds(
                            e.target.checked
                              ? [...ids, c.id]
                              : ids.filter((id) => id !== c.id),
                          )
                        }
                      />
                    </td>
                    <td>
                      <b>{groupName(c)}</b>
                      <small>{c.plate || "Plate pending"}</small>
                    </td>
                    <td>
                      <Pill tone={issue ? "amber" : "green"}>
                        {issue
                          ? ["Reserved", "Ongoing"].includes(issue.type)
                            ? "Booking overlap"
                            : "Unavailable"
                          : "Available"}
                      </Pill>
                      {issue && <small>{issue.label}</small>}
                    </td>
                    <td>{next ? fmt(next) : "After clearance"}</td>
                    <td>
                      {issue &&
                        !conflict(s, c.id, from, to, "", now, true) &&
                        can(user.role, "reserve") &&
                        availableRates(c, space).length > 0 && (
                          <Btn
                            onClick={() =>
                              open("newBooking", {
                                carId: c.id,
                                start: from,
                                end: to,
                              })
                            }
                          >
                            Reserve overlapping slot
                          </Btn>
                        )}
                      {can(user.role, "reserve") && (
                        <Btn
                          disabled={!next || !availableRates(c, space).length}
                          onClick={() =>
                            open("newBooking", {
                              carId: c.id,
                              start: next,
                              end: new Date(
                                Date.parse(next) +
                                  Date.parse(to) -
                                  Date.parse(from),
                              ).toISOString(),
                            })
                          }
                        >
                          {issue ? "Use next slot" : "Reserve"}
                        </Btn>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
      {compare.length > 0 && valid && (
        <Panel
          title="Package comparison"
          action={
            <button className="text-btn" onClick={() => setIds([])}>
              Clear comparison
            </button>
          }
        >
          <div className="comparison">
            {compare.map((c) => (
              <div key={c.id}>
                <h4>{groupName(c)}</h4>
                {availableRates(c, space).map((r) => (
                  <div className="compare-rate" key={r.id}>
                    <b>
                      {r.label} · {r.km} km
                    </b>
                    <span>
                      {money(r.base)} · {money(r.extra)}/extra km
                    </span>
                    <small>
                      Period estimate{" "}
                      {money(
                        price(r, from, to, {
                          ...settings(s).offer,
                          active:
                            settings(s).offer.active &&
                            (!settings(s).offer.cars?.length ||
                              settings(s).offer.cars.includes(c.id)),
                        }).total,
                      )}
                    </small>
                  </div>
                ))}
                {!availableRates(c, space).length && (
                  <small>Live rate pending</small>
                )}
              </div>
            ))}
          </div>
        </Panel>
      )}
      <Timeline />
    </>
  );
}
function GPS({ c }) {
  const { space } = useDesk(),
    [data, setData] = useState(null),
    [error, setError] = useState("");
  async function read() {
    setError("");
    try {
      const r = await fetch(
          "/api/gps?space=" + space + "&car=" + encodeURIComponent(c.id),
        ),
        d = await r.json();
      if (!r.ok) throw Error(d.error);
      setData(d);
    } catch (e) {
      setError(e.message);
    }
  }
  useEffect(() => {
    read();
  }, [c.id, c.gpsId, space]);
  return (
    <Panel
      title="CARGET GPS"
      action={
        <button className="text-btn" onClick={read}>
          Refresh
        </button>
      }
    >
      <div className="panel-padding gps">
        <Satellite size={23} />
        <div>
          <b>
            {error
              ? "Feed unavailable"
              : !data
                ? "Checking connection…"
                : !data.connected
                  ? "Disconnected"
                  : !data.fix
                    ? "Awaiting device location"
                    : data.fix.stale
                      ? "Last known position · stale"
                      : "Latest position"}
          </b>
          <p>
            {error ||
              data?.reason ||
              (data?.fix
                ? data.fix.lat +
                  ", " +
                  data.fix.lng +
                  " · Updated " +
                  fmt(data.fix.at)
                : "Read-only device telemetry")}
          </p>
          {data?.link && (
            <a
              className="text-btn"
              href={data.link}
              target="_blank"
              rel="noreferrer"
            >
              Open CARGET tracking
            </a>
          )}
        </div>
      </div>
    </Panel>
  );
}
export function CarDetail() {
  const { s, space, now, route, go, open, user, save, notice } = useDesk(),
    c = find(s.cars, route.id);
  if (!c) return <Empty title="Vehicle unavailable" />;
  const hist = s.bookings
    .filter((b) => b.carId === c.id)
    .sort((a, b) => b.created.localeCompare(a.created));
  const owner = find(s.owners, c.partner.ownerId);
  return (
    <>
      <button className="back" onClick={() => go("cars")}>
        <ChevronLeft size={16} /> Cars
      </button>
      <PageTitle
        title={groupName(c)}
        detail={(c.plate || "Registration pending") + " · Madhapur"}
        action={
          <div className="actions">
            <Pill>{carStatus(s, c, now)}</Pill>
            {user.role === "Owner" && (
              <Btn icon={Pencil} onClick={() => open("car", { id: c.id })}>
                Edit vehicle
              </Btn>
            )}
            {can(user.role, "reserve") && (
              <Btn
                kind="primary"
                icon={Plus}
                onClick={() => open("newBooking", { carId: c.id })}
              >
                Reserve
              </Btn>
            )}
          </div>
        }
      />
      <div className="two-panels">
        <Panel title="Vehicle details">
          <Facts
            entries={[
              ["Category", c.category + " · " + c.seats + " seats"],
              ["Powertrain", c.fuel + " · " + c.transmission],
              ["Odometer", c.odo.toLocaleString("en-IN") + " km"],
              ["Fleet owner", owner?.name || "Happy Cars Hyderabad"],
              ...(owner
                ? [
                    [
                      "Owner arrangement",
                      c.partner.mode +
                        " · " +
                        (c.partner.mode === "Percentage of rent"
                          ? c.partner.value + "%"
                          : money(c.partner.value)),
                    ],
                  ]
                : []),
              [
                "Next service",
                [c.serviceKm ? c.serviceKm + " km" : "", c.serviceDate]
                  .filter(Boolean)
                  .join(" · ") || "Not set",
              ],
              ...Object.entries(c.documents || {})
                .filter(([, v]) => v)
                .map(([k, v]) => [k + " expiry", v]),
            ]}
          />
        </Panel>
        <Panel
          title="Kilometre packages & prices"
          action={
            user.role === "Owner" && (
              <button
                className="text-btn"
                onClick={() => open("rate", { carId: c.id })}
              >
                <Plus size={15} /> Add package
              </button>
            )
          }
        >
          {c.rates.map((r) => (
            <Line
              key={r.id}
              title={r.label + " · " + money(r.base)}
              detail={r.km + " km included · " + money(r.extra) + "/extra km"}
              right={
                <Pill tone={r.active ? "green" : "grey"}>
                  {r.active ? "Active" : "Draft"}
                </Pill>
              }
              onClick={
                user.role === "Owner"
                  ? () => open("rate", { carId: c.id, id: r.id })
                  : undefined
              }
            />
          ))}
        </Panel>
      </div>
      <Timeline only={c} />
      <div className="two-panels">
        <Panel
          title="Service and blocks"
          action={
            can(user.role, "block") && (
              <button
                className="text-btn"
                onClick={() => open("block", { carId: c.id })}
              >
                <Plus size={15} /> Schedule
              </button>
            )
          }
        >
          {s.blocks
            .filter((x) => x.carId === c.id && !x.closed)
            .map((x) => (
              <Line
                key={x.id}
                title={x.type + " · " + x.note}
                detail={fmt(x.start) + " – " + fmt(x.end)}
                right={
                  can(user.role, "finishBlock") && (
                    <button
                      className="text-btn"
                      onClick={async () => {
                        try {
                          await save("finishBlock", { id: x.id });
                          notice("Block closed");
                        } catch (e) {
                          notice(e.message);
                        }
                      }}
                    >
                      Complete
                    </button>
                  )
                }
              />
            ))}
          <div className="panel-action actions">
            {can(user.role, "ready") && (
              <Btn onClick={() => open("ready", { carId: c.id })}>
                Set operating status
              </Btn>
            )}
            {can(user.role, "expense") && (
              <Btn onClick={() => open("expense", { carId: c.id })}>
                Log expense
              </Btn>
            )}
          </div>
        </Panel>
        <Panel
          title="Challans and incidents"
          action={
            can(user.role, "issue") && (
              <button
                className="text-btn"
                onClick={() => open("issue", { carId: c.id })}
              >
                <Plus size={15} /> Log issue
              </button>
            )
          }
        >
          {s.issues.filter((x) => x.carId === c.id).length ? (
            s.issues
              .filter((x) => x.carId === c.id)
              .map((x) => (
                <Line
                  key={x.id}
                  title={x.type}
                  detail={x.note + " · " + money(x.amount)}
                  right={
                    x.closed ? (
                      <Pill>Closed</Pill>
                    ) : can(user.role, "resolveIssue") ? (
                      <button
                        className="text-btn"
                        onClick={async () => {
                          try {
                            await save("resolveIssue", { id: x.id });
                            notice("Issue resolved");
                          } catch (e) {
                            notice(e.message);
                          }
                        }}
                      >
                        Resolve
                      </button>
                    ) : (
                      <Pill>Review</Pill>
                    )
                  }
                />
              ))
          ) : (
            <div className="panel-padding muted">No issues recorded</div>
          )}
        </Panel>
      </div>
      {user.role !== "Accounts" && <GPS c={c} />}
      <Panel title="Booking history">
        <BookingTable rows={hist} />
      </Panel>
    </>
  );
}
