"use client";
import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  LayoutDashboard,
  CalendarDays,
  CalendarRange,
  CarFront,
  UsersRound,
  ListChecks,
  Wallet,
  PanelsTopLeft,
  Plus,
  ChevronRight,
  Bell,
  MapPin,
  Layers,
  CircleCheck,
} from "lucide-react";
import { privateJSON, runConfirmed } from "../lib/client-requests.mjs";
import { SaveReceipt } from "./SaveReceipt";
import { Context, Brand, Btn } from "./core";
import { actions } from "../lib/fleet.mjs";
import { Home, Report } from "./Home";
import { Bookings, Fleet, Availability, CarDetail } from "./Fleet";
import { BookingDetail, BookingDialog } from "./Booking";
import {
  Others,
  Accounts,
  Customers,
  ActionList,
  AdminDialog,
} from "./Operations";

const groups = [
  {
    label: "Workspace",
    items: [
      ["dashboard", "Dashboard", LayoutDashboard],
      ["bookings", "Bookings", CalendarDays],
      ["availability", "Availability", CalendarRange],
      ["cars", "Cars", CarFront],
      ["customers", "Customers", UsersRound],
    ],
  },
  {
    label: "Management",
    items: [
      ["actions", "Action list", ListChecks],
      ["accounts", "Accounts", Wallet],
      ["others", "Others", PanelsTopLeft],
    ],
  },
];
const mobile = [
  ["dashboard", "Dashboard", LayoutDashboard],
  ["bookings", "Bookings", CalendarDays],
  ["+", "New booking", Plus],
  ["cars", "Cars", CarFront],
  ["others", "Others", PanelsTopLeft],
];
function parseRoute() {
  const raw = window.location.hash.slice(1) || "dashboard";
  const [loc, q] = raw.split("?");
  const [name, id] = loc.split("/");
  return {
    name,
    id: decodeURIComponent(id || ""),
    params: Object.fromEntries(new URLSearchParams(q || "")),
  };
}
const initRoute = { name: "dashboard", id: "", params: {} };
const bookingForms = [
  "newBooking",
  "handover",
  "correct",
  "fullExport",
  "return",
  "release",
  "extend",
  "cancel",
  "payment",
  "rentalRefund",
  "deposit",
  "refund",
  "applyDeposit",
  "message",
];
export default function Desk({ initial, asOf }) {
  const [snap, setSnap] = useState(initial),
    [route, setRoute] = useState(initRoute),
    [now, setNow] = useState(asOf),
    [modal, setModal] = useState(null),
    [toast, setToast] = useState(""),
    [period, setPeriod] = useState("This month"),
    [custom, setCustom] = useState({}),
    [network, setNetwork] = useState("");
  const toastTimer = useRef(0),
    stateRef = useRef(initial),
    pending = useRef(false);
  const { space, state: s, user } = snap;
  const requestScope = space + "/" + user.email;
  const accept = useCallback((data) => {
    if (
      data.space === stateRef.current.space &&
      data.revision >= stateRef.current.revision
    ) {
      setSnap(data);
      stateRef.current = data;
      setNetwork("");
    }
  }, []);
  const sync = useCallback(async () => {
    try {
      const d = await privateJSON(
        "/api/workspace?space=" + stateRef.current.space,
      );
      accept(d);
      setNow(Date.now());
    } catch (e) {
      setNetwork(e.message || "Connection interrupted.");
    }
  }, [accept]);
  useEffect(() => {
    const change = () => {
      const next = parseRoute();
      if (next.name === "new-booking") {
        setRoute(initRoute);
        setModal({ type: "newBooking", carId: next.id });
      } else {
        setRoute(next);
        setModal(null);
      }
      window.scrollTo(0, 0);
    };
    change();
    window.addEventListener("hashchange", change);
    const onFocus = () => {
      if (!document.hidden) sync();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    const t = setInterval(onFocus, 30000);
    return () => {
      window.removeEventListener("hashchange", change);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
      clearInterval(t);
    };
  }, [sync]);
  const notice = useCallback((text) => {
    setToast(text);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 3500);
  }, []);
  const go = useCallback((path) => {
    setModal(null);
    window.location.hash = path;
  }, []);
  const open = (type, data = {}) => setModal({ type, ...data });
  const close = useCallback(() => setModal(null), []);
  async function save(op, payload) {
    const result = await runConfirmed(
      requestScope,
      op,
      payload,
      async (token) => {
        const data = await privateJSON("/api/workspace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ space, op, payload, token }),
        });
        accept(data);
        setNow(Date.now());
        return data.result;
      },
    );
    return result;
  }
  const active =
    {
      booking: "bookings",
      car: "cars",
      partner: "accounts",
      report: "dashboard",
    }[route.name] || route.name;
  const label =
    groups.flatMap((g) => g.items).find((x) => x[0] === active)?.[1] ||
    "Dashboard";
  const unread =
    user.role === "Owner" ? (s.edits || []).filter((e) => !e.readAt) : [];
  const latest = user.role === "Owner" ? s.edits?.at(-1) : null;
  const lastNotice = useRef({ space, id: latest?.id });
  useEffect(() => {
    if (
      latest &&
      !latest.readAt &&
      lastNotice.current.space === space &&
      lastNotice.current.id !== latest.id &&
      latest.actor !== user.email
    )
      notice(
        (latest.bookingId || "Customer") +
          " updated by " +
          latest.by +
          " · See owner notifications",
      );
    lastNotice.current = { space, id: latest?.id };
  }, [space, latest, user.email, notice]);
  const outstanding = actions(s, now).length + unread.length;
  const ctx = {
    s,
    space,
    user,
    now,
    route,
    go,
    open,
    close,
    save,
    sync,
    accept,
    notice,
    period,
    setPeriod,
    custom,
    setCustom,
    modal,
    requestScope,
  };
  let body;
  switch (route.name) {
    case "bookings":
      body = <Bookings />;
      break;
    case "booking":
      body = (
        <BookingDetail
          key={route.id + "/" + (route.params.tab || "Overview")}
        />
      );
      break;
    case "cars":
      body = <Fleet />;
      break;
    case "car":
      body = <CarDetail />;
      break;
    case "availability":
      body = <Availability />;
      break;
    case "customers":
      body = <Customers />;
      break;
    case "actions":
      body = <ActionList />;
      break;
    case "accounts":
    case "partner":
      body = <Accounts />;
      break;
    case "others":
      body = <Others key={route.params.tab || "Workspace"} />;
      break;
    case "report":
      body = <Report />;
      break;
    default:
      body = <Home />;
  }
  const deskName = user.name;
  return (
    <Context.Provider value={ctx}>
      <div className="app-shell">
        <aside className="sidebar">
          <a
            className="brand-link"
            href="#dashboard"
            aria-label="Happy Cars dashboard"
          >
            <Brand />
          </a>
          <div className="side-nav">
            {groups.map((g) => (
              <div className="navgroup" key={g.label}>
                <small>{g.label}</small>
                {g.items.map(([key, title, Icon]) => (
                  <a
                    key={key}
                    href={"#" + key}
                    className={"navlink " + (active === key ? "selected" : "")}
                    aria-current={active === key ? "page" : undefined}
                  >
                    <Icon size={19} strokeWidth={1.8} />
                    <span>{title}</span>
                    {key === "actions" && outstanding > 0 && (
                      <em>{outstanding}</em>
                    )}
                  </a>
                ))}
              </div>
            ))}
          </div>
          <div className="side-foot">
            <div className="side-point">
              <MapPin size={17} />
              <div>
                <b>Madhapur</b>
                <small>Service point</small>
              </div>
            </div>
            <a className="profile" href="#others?tab=team">
              <span className="avatar">
                {deskName
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((x) => x[0])
                  .join("")
                  .toUpperCase()}
              </span>
              <span>
                <b>{deskName}</b>
                <small>{user.role}</small>
              </span>
              <ChevronRight size={16} />
            </a>
          </div>
        </aside>
        <div className="main">
          <div className="topbar">
            <div className="crumb">
              <Layers size={17} />
              <span>Workspace</span>
              <ChevronRight size={14} />
              <b>{label}</b>
            </div>
            <a className="mobile-brand" href="#dashboard">
              <Brand />
            </a>
            <div className="top-tools">
              <span className="live-status">
                <span className="space-dot" aria-hidden="true" />
                Live
              </span>
              <button
                className="iconbtn alerts"
                aria-label={
                  unread.length
                    ? "Open action list · " +
                      unread.length +
                      " unread edit" +
                      (unread.length === 1 ? "" : "s")
                    : "Open action list"
                }
                onClick={() => go("actions")}
              >
                <Bell size={19} />
                {unread.length ? (
                  <span className="hc-count">{unread.length}</span>
                ) : (
                  outstanding > 0 && <i />
                )}
              </button>
              {["Owner", "Booking desk"].includes(user.role) && (
                <Btn
                  kind="dark top-new"
                  icon={Plus}
                  onClick={() => open("newBooking")}
                >
                  New booking
                </Btn>
              )}
            </div>
          </div>
          <main className="content" key={space}>
            {network && (
              <div className="notice warn">
                <span>{network}</span>
                <button onClick={sync}>Retry</button>
              </div>
            )}
            <SaveReceipt
              scope={requestScope}
              space={space}
              go={go}
              sync={sync}
              notice={notice}
            />
            {body}
          </main>
        </div>
        <nav className="bottom-nav" aria-label="Mobile navigation">
          {mobile.map(([key, title, Icon]) =>
            key === "+" ? (
              <button
                className="fab-slot"
                key={key}
                onClick={() =>
                  ["Owner", "Booking desk"].includes(user.role)
                    ? open("newBooking")
                    : go("availability")
                }
                aria-label={
                  ["Owner", "Booking desk"].includes(user.role)
                    ? "New booking"
                    : "Check availability"
                }
              >
                <i>
                  <Plus size={26} />
                </i>
              </button>
            ) : (
              <a
                key={key}
                href={"#" + key}
                className={active === key ? "on" : ""}
              >
                <Icon size={19} />
                <small>{title}</small>
              </a>
            ),
          )}
        </nav>
        {modal &&
          (bookingForms.includes(modal.type) ? (
            <BookingDialog key={modal.type + "-" + (modal.id || "")} />
          ) : (
            <AdminDialog key={modal.type + "-" + (modal.id || "")} />
          ))}
        {toast && (
          <div role="status" className="toast">
            <CircleCheck size={17} />
            {toast}
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
