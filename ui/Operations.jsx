"use client";
import React, { useState, useEffect } from "react";
import { FilePicker, Attachments, documentJobs, useFileQueue } from "./Files";
import { OwnerInbox } from "./Edits";
import { VideoStorage } from "./Videos";
import { InstallApp } from "./InstallApp";
import {
  Plus,
  CalendarRange,
  UsersRound,
  Wallet,
  ChartNoAxesCombined,
  MessageCircle,
  FileText,
  Download,
  ChevronLeft,
  ChevronRight,
  ListChecks,
  LogOut,
  LoaderCircle,
} from "lucide-react";
import {
  useDesk,
  Btn,
  Panel,
  PageTitle,
  Empty,
  Pill,
  Input,
  Select,
  Area,
  Check as Tick,
  Facts,
  Line,
  Drawer,
  Form,
  BookingTable,
} from "./core";
import { SearchBox } from "./Fleet";
import { exportCsv } from "./Home";
import {
  find,
  settings,
  groupName,
  customerOf,
  carOf,
  bill,
  ownerShare,
  actions,
  money,
  fmt,
  inIST,
  fromIST,
  HOUR,
  METHODS,
  GEAR,
  dateKey,
} from "../lib/fleet.mjs";
import { can } from "../lib/commands.mjs";
export function Customers() {
  const { s, user, open } = useDesk(),
    [q, setQ] = useState("");
  const rows = s.customers.filter((c) =>
    (c.name + " " + c.phone).toLowerCase().includes(q.toLowerCase()),
  );
  return (
    <>
      <PageTitle
        title="Customers"
        detail="Rental history and original licence checks"
        action={
          can(user.role, "customer") && (
            <Btn kind="primary" icon={Plus} onClick={() => open("customer")}>
              Add customer
            </Btn>
          )
        }
      />
      <div className="toolbar">
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder="Search customers or mobile"
        />
        <span className="count">{rows.length} customers</span>
      </div>
      <Panel>
        {rows.length ? (
          rows.map((c) => (
            <Line
              key={c.id}
              title={c.name}
              detail={
                (c.phone || "No phone entered") +
                " · " +
                s.bookings.filter((b) => b.customerId === c.id).length +
                " bookings"
              }
              right={
                <Pill tone={c.checked ? "green" : "amber"}>
                  {c.checked ? "DL checked" : "Check pending"}
                </Pill>
              }
              onClick={() => open("customerDetail", { id: c.id })}
            />
          ))
        ) : (
          <Empty title="No customers found" />
        )}
      </Panel>
    </>
  );
}
export function ActionList() {
  const { s, now, go } = useDesk(),
    [priority, setP] = useState("All priorities"),
    [q, setQ] = useState("");
  const list = actions(s, now),
    rows = list.filter(
      (a) =>
        (priority === "All priorities" || a.priority === priority) &&
        (a.title + " " + a.subject + " " + a.detail)
          .toLowerCase()
          .includes(q.toLowerCase()),
    );
  return (
    <>
      <PageTitle
        title="Action list"
        detail="Returns, custody, refunds and fleet follow-ups"
      />
      <OwnerInbox />
      <div className="toolbar">
        <SearchBox
          value={q}
          onChange={setQ}
          placeholder="Search action, vehicle or booking"
        />
        <select
          value={priority}
          aria-label="Priority"
          onChange={(e) => setP(e.target.value)}
        >
          {["All priorities", "Urgent", "Review"].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <span className="count">{rows.length} open</span>
      </div>
      <Panel>
        {rows.length ? (
          rows.map((a, i) => (
            <Line
              key={i}
              title={a.title + " · " + a.subject}
              detail={a.detail}
              right={<Pill>{a.priority}</Pill>}
              onClick={() =>
                go(
                  a.link +
                    (a.title === "Refund pending" ||
                    a.title === "Security awaiting release"
                      ? "?tab=Security"
                      : ""),
                )
              }
            />
          ))
        ) : (
          <Empty title="No open actions in this view" />
        )}
      </Panel>
    </>
  );
}
function Partner({ id }) {
  const { s, user, go, open } = useDesk(),
    owner = find(s.owners, id),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("");
  if (!owner) return <Empty title="Partner unavailable" />;
  const scoped = (t) =>
    (!from || dateKey(t) >= from) && (!to || dateKey(t) <= to);
  const trips = s.bookings.filter(
      (b) => b.status === "Completed" && b.partner?.ownerId === id,
    ),
    paid = s.payouts.filter((p) => p.ownerId === id);
  const rows = trips.filter((b) => scoped(b.returned.at)),
    pays = paid.filter((p) => scoped(p.at));
  const share = rows.reduce((a, b) => a + ownerShare(b), 0),
    settled = pays.reduce((a, b) => a + b.amount, 0),
    payable =
      trips.reduce((a, b) => a + ownerShare(b), 0) -
      paid.reduce((a, b) => a + b.amount, 0);
  return (
    <>
      <button className="back" onClick={() => go("accounts")}>
        <ChevronLeft size={16} /> Accounts
      </button>
      <PageTitle
        title={owner.name}
        detail="Partner statement"
        action={
          <div className="actions">
            {can(user.role, "payout") && (
              <Btn
                disabled={payable <= 0}
                kind="primary"
                onClick={() => open("payout", { id })}
              >
                Record payout
              </Btn>
            )}
            {user.role === "Owner" && (
              <Btn onClick={() => open("owner", { id })}>Edit owner</Btn>
            )}
          </div>
        }
      />
      <div className="toolbar">
        <Input
          label="From date"
          type="date"
          value={from}
          onChange={(e) => setFrom(e.target.value)}
        />
        <Input
          label="To date"
          type="date"
          value={to}
          onChange={(e) => setTo(e.target.value)}
        />
        <Btn
          icon={Download}
          onClick={() =>
            exportCsv("Owner-statement", [
              ["Type", "Reference", "Date", "Amount ₹"],
              ...rows.map((b) => [
                "Earning",
                b.id,
                fmt(b.returned.at),
                ownerShare(b),
              ]),
              ...pays.map((p) => ["Paid", p.note, fmt(p.at), p.amount]),
            ])
          }
        >
          CSV
        </Btn>
      </div>
      <div className="summary-cards">
        {[
          [
            "Rental income",
            rows.reduce((a, b) => a + bill(b).rent - bill(b).discount, 0),
          ],
          ["Owner share", share],
          ["Paid in period", settled],
          ["Lifetime payable", payable],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <b>{money(v)}</b>
          </div>
        ))}
      </div>
      <Panel title="Supplied cars">
        {s.cars
          .filter((c) => c.partner?.ownerId === id)
          .map((c) => (
            <Line
              key={c.id}
              title={groupName(c)}
              detail={
                c.partner.mode +
                " · " +
                (c.partner.mode === "Percentage of rent"
                  ? c.partner.value + "%"
                  : money(c.partner.value)) +
                " · " +
                c.partner.unit
              }
              onClick={() => go("car/" + c.id)}
            />
          ))}
      </Panel>
      <Panel title="Earnings by booking">
        {rows.length ? (
          rows.map((b) => (
            <Line
              key={b.id}
              title={b.id + " · " + groupName(carOf(s, b))}
              detail={
                "Agency share " +
                money(bill(b).rent - bill(b).discount - ownerShare(b)) +
                " · " +
                fmt(b.returned.at)
              }
              right={money(ownerShare(b))}
              onClick={() => go("booking/" + b.id)}
            />
          ))
        ) : (
          <Empty title="No completed partner bookings in this period" />
        )}
      </Panel>
      <Panel title="Payout history">
        {pays.length ? (
          pays.map((p) => (
            <Line
              key={p.id}
              title={money(p.amount) + " · " + p.method}
              detail={p.note || p.by}
              right={fmt(p.at)}
            />
          ))
        ) : (
          <Empty title="No payouts in this period" />
        )}
      </Panel>
    </>
  );
}
export function Accounts() {
  const { s, user, route, go, open } = useDesk(),
    [tab, setTab] = useState("Partners");
  if (route.name === "partner") return <Partner id={route.id} />;
  const total = s.bookings.reduce((n, b) => n + bill(b).paid, 0),
    deposit = s.bookings.reduce((n, b) => n + bill(b).deposit, 0),
    due = s.bookings
      .filter((b) => b.status === "Completed")
      .reduce((n, b) => n + Math.max(0, bill(b).due), 0),
    payable =
      s.bookings.reduce((n, b) => n + ownerShare(b), 0) -
      s.payouts.reduce((n, p) => n + p.amount, 0);
  return (
    <>
      <PageTitle
        title="Accounts"
        detail="Rental payments, refundable security and partner settlements"
        action={
          user.role === "Owner" && (
            <Btn kind="primary" icon={Plus} onClick={() => open("owner")}>
              Add partner
            </Btn>
          )
        }
      />
      <div className="summary-cards">
        {[
          ["Rental payments", total, "Rental payments"],
          ["Cash security held", deposit, "Deposits"],
          ["Outstanding invoices", due, "Invoices"],
          ["Partner payable", payable, "Partners"],
        ].map(([k, v, t]) => (
          <button key={k} onClick={() => setTab(t)}>
            <small>{k}</small>
            <b>{money(v)}</b>
          </button>
        ))}
      </div>
      <div className="tabs">
        {[
          "Partners",
          "Rental payments",
          "Deposits",
          "Invoices",
          "Expenses",
        ].map((k) => (
          <button
            key={k}
            className={k === tab ? "current" : ""}
            onClick={() => setTab(k)}
          >
            {k}
          </button>
        ))}
      </div>
      {tab === "Partners" && (
        <Panel title="Partner owners">
          {s.owners.length ? (
            s.owners.map((o) => {
              const bookings = s.bookings.filter(
                  (b) => b.partner?.ownerId === o.id,
                ),
                earned = bookings.reduce((n, b) => n + ownerShare(b), 0),
                paid = s.payouts
                  .filter((p) => p.ownerId === o.id)
                  .reduce((n, p) => n + p.amount, 0);
              return (
                <Line
                  key={o.id}
                  title={o.name}
                  detail={
                    s.cars.filter((c) => c.partner?.ownerId === o.id).length +
                    " supplied cars · Earned " +
                    money(earned) +
                    " · Paid " +
                    money(paid)
                  }
                  right={money(earned - paid) + " due"}
                  onClick={() => go("partner/" + o.id)}
                />
              );
            })
          ) : (
            <Empty title="No partner owners" />
          )}
        </Panel>
      )}
      {tab === "Rental payments" && (
        <Panel title="Rental ledger">
          {s.bookings
            .flatMap((b) => b.payments.map((p) => ({ ...p, bid: b.id })))
            .sort((a, b) => b.at.localeCompare(a.at))
            .map((p) => (
              <Line
                key={p.id}
                title={p.bid + " · " + money(p.amount)}
                detail={p.method + " · " + p.note}
                right={fmt(p.at)}
                onClick={() =>
                  go("booking/" + p.bid + "?tab=Bill%20%26%20payments")
                }
              />
            ))}
          {!s.bookings.some((b) => b.payments.length > 0) && <Empty />}
        </Panel>
      )}
      {tab === "Deposits" && (
        <Panel title="Refundable cash ledger">
          {s.bookings
            .filter((b) => b.deposits.length)
            .map((b) => (
              <Line
                key={b.id}
                title={b.id + " · " + customerOf(s, b).name}
                detail={b.deposits.length + " ledger entries"}
                right={money(bill(b).deposit) + " held"}
                onClick={() => go("booking/" + b.id + "?tab=Security")}
              />
            ))}
          {!s.bookings.some((b) => b.deposits.length) && (
            <Empty title="No cash security entries" />
          )}
        </Panel>
      )}
      {tab === "Invoices" && (
        <Panel title="Outstanding returned trips">
          <BookingTable
            rows={s.bookings.filter(
              (b) => b.status === "Completed" && bill(b).due > 0,
            )}
          />
        </Panel>
      )}
      {tab === "Expenses" && (
        <Panel
          title="Operating expenses"
          action={
            can(user.role, "expense") && (
              <Btn onClick={() => open("expense")}>Log expense</Btn>
            )
          }
        >
          {s.expenses.length ? (
            s.expenses.map((x) => (
              <Line
                key={x.id}
                title={x.category + " · " + groupName(find(s.cars, x.carId))}
                detail={x.note + " · " + fmt(x.at)}
                right={money(x.amount)}
                onClick={() => go("car/" + x.carId)}
              />
            ))
          ) : (
            <Empty title="No operating expenses" />
          )}
        </Panel>
      )}
    </>
  );
}
function Team() {
  const { user, open } = useDesk(),
    [staff, setStaff] = useState(null),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    async function load() {
      if (user.role !== "Owner") return;
      try {
        const r = await fetch("/api/staff"),
          d = await r.json();
        if (!r.ok) throw Error(d.error);
        if (active) setStaff(d.staff);
      } catch (e) {
        if (active) setError(e.message);
      }
    }
    void load();
    const h = () => load();
    window.addEventListener("fleet-team-change", h);
    return () => {
      active = false;
      window.removeEventListener("fleet-team-change", h);
    };
  }, [user.role]);
  return (
    <Panel
      title="Staff access"
      action={
        user.role === "Owner" && (
          <Btn icon={Plus} onClick={() => open("staff")}>
            Add staff role
          </Btn>
        )
      }
    >
      <div className="panel-padding">
        <p className="muted">
          The owner grants private Site access to each staff email, then assigns
          its desk role here.
        </p>
      </div>
      {error && <p className="form-error">{error}</p>}
      {staff ? (
        staff.map((x) => (
          <Line
            key={x.email}
            title={x.name}
            detail={x.email}
            right={x.role}
            onClick={
              x.role === "Owner"
                ? undefined
                : () => open("staff", { person: x })
            }
          />
        ))
      ) : (
        <Line title={user.name} detail={user.email} right={user.role} />
      )}
    </Panel>
  );
}
export function Others() {
  const { s, user, route, go, open } = useDesk(),
    conf = settings(s);
  const [tab, setTab] = useState(
    route.params.tab === "team" ? "Team" : "Workspace",
  );
  const menus = [
    [
      "Availability",
      "Per-car calendars and package comparison",
      CalendarRange,
      () => go("availability"),
    ],
    [
      "Customers",
      "Licence checks and booking history",
      UsersRound,
      () => go("customers"),
    ],
    [
      "Car owners & payouts",
      "Partner statements and settlements",
      Wallet,
      () => go("accounts"),
    ],
    [
      "Action list",
      "Late returns, refunds, documents and challans",
      ListChecks,
      () => go("actions"),
    ],
    [
      "Reports",
      "Period collections, ledger entries and CSV",
      ChartNoAxesCombined,
      () => go("report/collections"),
    ],
    [
      "WhatsApp templates",
      "English and conversational Telugu",
      MessageCircle,
      () => open("templates"),
    ],
  ];
  return (
    <>
      <PageTitle
        title="Others"
        detail="Operations, staff and workspace settings"
      />
      <div className="tabs">
        {[
          "Workspace",
          ...(user.role === "Owner" ? ["Video storage"] : []),
          "Settings",
          "Team",
        ].map((k) => (
          <button
            key={k}
            className={tab === k ? "current" : ""}
            onClick={() => setTab(k)}
          >
            {k}
          </button>
        ))}
      </div>
      {tab === "Video storage" && <VideoStorage />}
      {tab === "Workspace" && (
        <>
          <div className="menu-grid">
            {menus.map(([title, desc, Icon, action]) => (
              <button key={title} onClick={action}>
                <span className="square-icon honey">
                  <Icon size={19} />
                </span>
                <span>
                  <b>{title}</b>
                  <small>{desc}</small>
                </span>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
          <Panel title="Desk resources">
            <div className="panel-action actions">
              <InstallApp />
              <a
                className="btn secondary"
                href="/assets/rental-agreement.pdf"
                target="_blank"
                rel="noreferrer"
              >
                <FileText size={16} /> Happy Cars A4 agreement
              </a>
            </div>
          </Panel>
        </>
      )}
      {tab === "Team" && (
        <>
          <Team />
          <div className="panel-action">
            <button
              type="button"
              className="btn secondary"
              onClick={async () => {
                document.documentElement.classList.add("fleet-transition");
                try {
                  localStorage.setItem("hc-signout-event", crypto.randomUUID());
                } catch {}
                try {
                  await fetch("/api/auth/logout", { method: "POST" });
                } catch {}
                window.location.href = "/";
              }}
            >
              <LogOut size={16} /> Sign out
            </button>
          </div>
        </>
      )}
      {tab === "Settings" && (
        <>
          <Panel
            title="Booking settings"
            action={
              user.role === "Owner" && (
                <Btn onClick={() => open("settings")}>Edit settings</Btn>
              )
            }
          >
            <Facts
              entries={[
                ["Service point", "Madhapur, Hyderabad"],
                ["Time zone", "Asia/Kolkata"],
                ["Turnaround buffer", conf.bufferMinutes + " minutes"],
                [
                  "Seven-day offer",
                  conf.offer.active ? "Active · 8th day free" : "Inactive",
                ],
                [
                  "Free-day kilometres",
                  conf.offer.freeKm ? "Included" : "Paid days only",
                ],
                ["Fuel terms", conf.offer.fuel],
                [
                  "Eligible cars",
                  conf.offer.cars?.length
                    ? conf.offer.cars
                        .map((id) => groupName(find(s.cars, id)))
                        .join(", ")
                    : "All vehicles",
                ],
                ...GEAR.map((k) => [k + " in inventory", conf.inventory[k]]),
              ]}
            />
          </Panel>
          <Panel title="Live tariffs">
            <div className="panel-padding">
              <p className="muted">
                Select a vehicle and open Rate cards. Only the owner can
                activate a package for bookings.
              </p>
              <Btn onClick={() => go("cars")}>Manage vehicle rates</Btn>
            </div>
          </Panel>
          <Panel title="CARGET connection">
            <div className="panel-padding">
              <p className="muted">
                Set the private runtime variable CARGET_FEED_URL to your
                authorised HTTPS fleet feed. The feed returns deviceId, lat, lng
                and updatedAt for each vehicle. An optional CARGET_TOKEN
                authenticates the read-only request. Match the device ID under
                Edit vehicle.
              </p>
            </div>
          </Panel>
        </>
      )}
    </>
  );
}
function formInitCar(c) {
  return (
    c || {
      name: "",
      variant: "",
      category: "SUV",
      plate: "",
      fuel: "Diesel",
      transmission: "Automatic",
      seats: 5,
      odo: 0,
      serviceKm: 0,
      documents: {},
      partner: {
        ownerId: "",
        mode: "Percentage of rent",
        value: 0,
        unit: "Per booking",
      },
    }
  );
}
function CarForm({ c, s }) {
  const x = formInitCar(c);
  return (
    <>
      <h3>Vehicle</h3>
      <div className="form-grid">
        <Input
          label="Make and model"
          name="name"
          defaultValue={x.name}
          required
        />
        <Input
          label="Variant / colour"
          name="variant"
          defaultValue={x.variant}
        />
        <Input label="Registration" name="plate" defaultValue={x.plate} />
        <Select
          label="Category"
          name="category"
          options={["SUV", "Sedan", "Luxury", "MPV", "Hatchback", "Other"]}
          defaultValue={x.category}
        />
        <Select
          label="Fuel"
          name="fuel"
          options={["Petrol", "Diesel", "CNG", "Hybrid", "Electric"]}
          defaultValue={x.fuel}
        />
        <Select
          label="Transmission"
          name="transmission"
          options={["Automatic", "Manual"]}
          defaultValue={x.transmission}
        />
        <Input
          label="Seats"
          name="seats"
          type="number"
          min="1"
          max="20"
          defaultValue={x.seats}
        />
        <Input
          label="Current odometer"
          name="odo"
          min={x.odo}
          type="number"
          defaultValue={x.odo}
        />
      </div>
      <h3>Kilometre pricing</h3>
      <Input
        label="Default excess kilometre price (₹/km)"
        name="defaultExtra"
        type="number"
        step=".01"
        min="0"
        defaultValue={x.defaultExtra ?? ""}
        hint="Used when adding a new package for this car."
      />
      {c?.rates?.length > 0 && (
        <Tick name="applyExtra">
          Apply this price to this car’s existing packages for future bookings
        </Tick>
      )}
      <h3>Service and document expiry</h3>
      <div className="form-grid">
        <Input
          label="Next service (km)"
          name="serviceKm"
          type="number"
          min="0"
          defaultValue={x.serviceKm || ""}
        />
        <Input
          label="Next service date"
          name="serviceDate"
          type="date"
          defaultValue={x.serviceDate}
        />
        {["Insurance", "PUC", "RC", "Permit / fitness"].map((k) => (
          <Input
            key={k}
            label={k + " expiry"}
            name={"doc-" + k}
            type="date"
            defaultValue={x.documents?.[k]}
          />
        ))}
      </div>
      <h3>Partner arrangement</h3>
      <div className="form-grid">
        <Select
          label="Vehicle owner"
          name="ownerId"
          defaultValue={x.partner.ownerId}
        >
          <option value="">Happy Cars · company-owned</option>
          {s.owners.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </Select>
        <Select
          label="Commission model"
          name="mode"
          options={[
            "Percentage of rent",
            "Fixed agency margin",
            "Owner fixed rate",
          ]}
          defaultValue={x.partner.mode}
        />
        <Input
          label="Value (% or ₹)"
          name="value"
          type="number"
          min="0"
          step=".01"
          defaultValue={x.partner.value}
        />
        <Select
          label="Settlement unit"
          name="unit"
          options={["Per booking", "Per rental unit"]}
          defaultValue={x.partner.unit}
        />
      </div>
      <h3>CARGET tracking</h3>
      <div className="form-grid">
        <Input label="Device ID" name="gpsId" defaultValue={x.gpsId} />
        <Input
          label="Private HTTPS tracking link"
          name="gpsLink"
          type="url"
          defaultValue={x.gpsLink}
        />
      </div>
    </>
  );
}
export function AdminDialog() {
  const uploads = useFileQueue(),
    [files, setFiles] = useState([]);
  const { s, user, now, modal, close, save, go, open, notice } =
    useDesk();
  const t = modal.type;
  const c = find(s.cars, modal.carId || (t === "car" ? modal.id : "")),
    r = c && t === "rate" ? find(c.rates, modal.id) : null,
    customer = find(s.customers, modal.id),
    owner = find(s.owners, modal.id),
    conf = settings(s);
  const titles = {
    car: modal.id ? "Edit vehicle" : "Add vehicle",
    customer: modal.id ? "Edit customer" : "Add customer",
    customerDetail: customer?.name || "Customer",
    rate: r ? "Edit rate card" : "Add rate card",
    block: "Schedule fleet block",
    ready: "Operating status",
    issue: "Log a vehicle issue",
    expense: "Record operating expense",
    owner: owner ? "Edit partner owner" : "Add partner owner",
    payout: "Record partner payout",
    settings: "Booking settings",
    staff: modal.person ? "Edit staff role" : "Add staff role",
    templates: "Choose a booking",
  };
  if (t === "customerDetail") {
    if (!customer) return null;
    return (
      <Drawer title={titles[t]} sub="Customer profile" onClose={close}>
        <div className="form-content">
          <Facts
            entries={[
              ["Contact", customer.phone || "—"],
              ["Current address", customer.address || "—"],
              ...(customer.dl ? [["Driving licence", customer.dl]] : []),
              ["Licence expiry", customer.expiry || "Pending"],
              [
                "Original check",
                customer.checked
                  ? "Checked by " + customer.checkedBy
                  : "Pending",
              ],
            ]}
          />
          {can(user.role, "customer") && (
            <Btn onClick={() => open("customer", { id: customer.id })}>
              Edit customer
            </Btn>
          )}
          {can(user.role, "media") && (
            <Attachments b={customer} kind="Customer document" allow />
          )}
          <h3>Rental history</h3>
          {s.bookings
            .filter((b) => b.customerId === customer.id)
            .map((b) => (
              <Line
                key={b.id}
                title={b.id + " · " + groupName(carOf(s, b))}
                detail={fmt(b.start)}
                right={<Pill>{b.status}</Pill>}
                onClick={() => go("booking/" + b.id)}
              />
            ))}
        </div>
      </Drawer>
    );
  }
  if (t === "templates")
    return (
      <Drawer title={titles[t]} sub="WhatsApp templates" onClose={close}>
        <div className="form-content">
          {s.bookings.length ? (
            s.bookings
              .slice()
              .reverse()
              .map((b) => (
                <Line
                  key={b.id}
                  title={b.id + " · " + customerOf(s, b).name}
                  detail={groupName(carOf(s, b))}
                  onClick={() => open("message", { id: b.id })}
                />
              ))
          ) : (
            <Empty title="Create a booking to draft a message" />
          )}
        </div>
      </Drawer>
    );
  return (
    <Drawer
      title={titles[t] || "Edit"}
      sub={c ? groupName(c) : "Happy Cars Hyderabad"}
      onClose={close}
      wide={t === "car"}
    >
      <Form
        beforeFooter={
          uploads.status && (
            <div className="upload-loader" role="status" aria-live="polite">
              <LoaderCircle size={16} className="hc-spin" />
              <span>{uploads.status}</span>
            </div>
          )
        }
        submit={
          uploads.status
            ? "Retry remaining files"
            : t === "rate"
              ? "Save package"
              : t === "payout"
                ? "Record payout"
                : "Save changes"
        }
        onSubmit={async (p, f) => {
          let payload = { ...p };
          if (t === "staff") {
            const resp = await fetch("/api/staff", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...p, remove: f.has("remove") }),
              }),
              d = await resp.json();
            if (!resp.ok) throw Error(d.error);
            window.dispatchEvent(new Event("fleet-team-change"));
            close();
            notice("Staff role saved");
            return;
          }
          if (t === "car")
            payload = {
              ...p,
              carId: modal.id,
              applyExtra: f.has("applyExtra"),
              documents: Object.fromEntries(
                ["Insurance", "PUC", "RC", "Permit / fitness"].map((k) => [
                  k,
                  p["doc-" + k],
                ]),
              ),
            };
          if (t === "customer")
            payload = {
              name: p.name,
              phone: p.phone,
              expiry: p.expiry,
              address: p.address,
              id: modal.id,
              checked: f.has("checked"),
              documents: (customer?.media || []).map((m, i) => ({
                id: m.id,
                name: f.get("docName" + i),
                archived: f.has("superseded" + i),
                original: m.name,
                wasArchived: m.archived,
              })),
            };
          if (t === "rate")
            payload = {
              ...p,
              carId: modal.carId,
              rateId: modal.id,
              activate: f.has("activate"),
            };
          if (t === "block")
            payload = {
              ...p,
              carId: modal.carId,
              start: fromIST(p.start),
              end: fromIST(p.end),
            };
          if (["ready", "issue", "expense"].includes(t))
            payload = { ...p, carId: modal.carId || p.carId };
          if (t === "payout") payload = { ...p, ownerId: modal.id };
          if (t === "owner") payload = { ...p, id: modal.id };
          if (t === "settings")
            payload = {
              ...p,
              active: f.has("active"),
              freeKm: f.has("freeKm"),
              cars: f.getAll("cars"),
              inventory: Object.fromEntries(GEAR.map((k) => [k, p[k]])),
            };
          const res =
            t === "customer"
              ? await uploads.commit(
                  () => save(t, payload),
                  (res) => documentJobs(files, res.id),
                )
              : await save(t, payload);
          close();
          notice("Changes saved");
          if (t === "car" && !modal.id) go("car/" + res.id);
        }}
      >
        {t === "car" && <CarForm c={c} s={s} />}
        {t === "customer" && (
          <div className="form-grid">
            <Input
              label="Name"
              name="name"
              defaultValue={customer?.name}
              required
            />
            <Input
              label="Mobile"
              name="phone"
              type="tel"
              defaultValue={customer?.phone}
            />
            <Area
              label="Current address"
              name="address"
              defaultValue={customer?.address}
            />
            <Input
              type="date"
              label="Licence expiry (optional)"
              name="expiry"
              defaultValue={customer?.expiry}
            />
            {customer?.expiry && customer.expiry < dateKey(now) && (
              <div className="notice warn wide" role="status">
                Licence expiry date ({customer.expiry}) has passed. Saving is
                still permitted.
              </div>
            )}
            {(customer?.media || []).map((m, i) => (
              <div className="hc-files" key={m.id}>
                <Input
                  label={"Document " + (i + 1) + " · file name"}
                  name={"docName" + i}
                  defaultValue={m.name}
                  required
                />
                <Tick name={"superseded" + i} defaultChecked={!!m.archived}>
                  Mark as superseded
                </Tick>
              </div>
            ))}
            <FilePicker files={files} onChange={setFiles} />
            <Tick name="checked" defaultChecked={customer?.checked}>
              Valid original licence checked
            </Tick>
          </div>
        )}
        {t === "rate" && (
          <>
            <div className="form-grid">
              <Input
                label="Package name"
                name="label"
                required
                defaultValue={r?.label}
                placeholder="e.g. 24 hours · 300 km"
              />
              <Input
                label="Duration in hours"
                name="hours"
                required
                min="1"
                type="number"
                defaultValue={r?.hours || 24}
              />
              <Input
                label="Base rent (₹)"
                name="base"
                step=".01"
                required
                type="number"
                min="1"
                defaultValue={r?.base}
              />
              <Input
                label="Included kilometres"
                name="km"
                required
                type="number"
                min="0"
                defaultValue={r?.km}
              />
              <Input
                label="Price per excess km (₹)"
                name="extra"
                required
                type="number"
                min="0"
                step=".01"
                defaultValue={r?.extra ?? c?.defaultExtra ?? ""}
              />
            </div>
            <div className="notice">
              <b>Billing rule</b>
              <span>
                Each started package unit adds its base rent and included
                kilometres. Confirmed bookings retain the rate saved at
                reservation.
              </span>
            </div>
            <Tick name="activate" defaultChecked={r?.active}>
              I confirm this tariff for live bookings
            </Tick>
          </>
        )}
        {t === "block" && (
          <>
            <Select
              label="Block type"
              name="type"
              options={["Cleaning", "Maintenance", "Blocked"]}
            />
            <div className="form-grid">
              <Input
                label="Start · IST"
                name="start"
                type="datetime-local"
                defaultValue={inIST(now)}
                required
              />
              <Input
                label="End · IST"
                name="end"
                type="datetime-local"
                defaultValue={inIST(now + 2 * HOUR)}
                required
              />
            </div>
            <Area label="Reason / workshop" name="note" required />
          </>
        )}
        {t === "ready" && (
          <Select
            label="Vehicle operating status"
            name="state"
            defaultValue={c?.state}
            options={["Available", "Cleaning", "Maintenance", "Inactive"]}
          />
        )}
        {t === "issue" && (
          <>
            <Select
              label="Issue type"
              name="type"
              options={[
                "Outstanding challan",
                "Incident",
                "Breakdown",
                "Repair follow-up",
              ]}
            />
            <Area name="note" label="Details / reference" required />
            <Input
              name="amount"
              label="Amount (₹)"
              type="number"
              min="0"
              step=".01"
            />
          </>
        )}
        {t === "expense" && (
          <>
            {!modal.carId && (
              <Select
                label="Vehicle"
                name="carId"
                options={s.cars.map((x) => ({
                  value: x.id,
                  label: groupName(x),
                }))}
              />
            )}
            <Select
              label="Category"
              name="category"
              options={[
                "Servicing",
                "Repair",
                "Cleaning",
                "Insurance",
                "Other",
              ]}
            />
            <Input
              label="Expense (₹)"
              type="number"
              name="amount"
              min=".01"
              step=".01"
              required
            />
            <Area name="note" label="Description or bill reference" />
          </>
        )}
        {t === "owner" && (
          <>
            <Input
              name="name"
              label="Partner name"
              defaultValue={owner?.name}
              required
            />
            <Input
              type="tel"
              name="contact"
              label="Contact number"
              defaultValue={owner?.contact}
            />
          </>
        )}
        {t === "payout" && (
          <>
            <h3>{owner.name}</h3>
            <Input
              label="Payout amount (₹)"
              name="amount"
              type="number"
              min=".01"
              step=".01"
              required
            />
            <Select
              label="Method"
              name="method"
              options={METHODS}
              defaultValue="Bank transfer"
            />
            <Area label="Settlement reference" name="note" />
          </>
        )}
        {t === "settings" && (
          <>
            <Input
              label="Turnaround buffer (minutes)"
              type="number"
              name="bufferMinutes"
              min="0"
              max="1440"
              defaultValue={conf.bufferMinutes}
            />
            <h3>Inventory on hand</h3>
            <div className="form-grid">
              {GEAR.map((k) => (
                <Input
                  label={k}
                  name={k}
                  type="number"
                  min="0"
                  key={k}
                  defaultValue={conf.inventory[k]}
                />
              ))}
            </div>
            <h3>Rent seven days, get the eighth free</h3>
            <Tick name="active" defaultChecked={conf.offer.active}>
              Activate on eligible 24-hour packages
            </Tick>
            <Tick name="freeKm" defaultChecked={conf.offer.freeKm}>
              Include package kilometres for the free day
            </Tick>
            <Input
              label="Fuel terms"
              name="fuel"
              defaultValue={conf.offer.fuel}
              required
            />
            <h4>Eligible cars</h4>
            <small>Leave all unchecked to include every car.</small>
            <div className="checks">
              {s.cars.map((c) => (
                <Tick
                  key={c.id}
                  name="cars"
                  value={c.id}
                  defaultChecked={conf.offer.cars?.includes(c.id)}
                >
                  {groupName(c)}
                </Tick>
              ))}
            </div>
          </>
        )}
        {t === "staff" && (
          <>
            <Input
              label="Staff name"
              name="name"
              defaultValue={modal.person?.name}
              required
            />
            <Input
              label="Staff email"
              name="email"
              type="email"
              defaultValue={modal.person?.email}
              readOnly={!!modal.person}
              required
            />
            <Select
              name="role"
              label="Staff role"
              options={["Booking desk", "Handover", "Accounts"]}
              defaultValue={modal.person?.role}
            />
            {modal.person && <Tick name="remove">Remove this staff role</Tick>}
            <div className="notice">
              Grant access to this email in private Site sharing as well.
            </div>
          </>
        )}
      </Form>
    </Drawer>
  );
}
