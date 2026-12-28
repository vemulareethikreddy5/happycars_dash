"use client";
import { FilePicker, documentJobs, proofJobs, useFileQueue } from "./Files";
import PaymentLines from "./PaymentLines";
import React, { useState } from "react";
import { Check, Plus, Search, CarFront, UserRound, LoaderCircle } from "lucide-react";
import {
  pendingRequest,
  clearRequest,
  privateJSON,
} from "../lib/client-requests.mjs";
import {
  useDesk,
  Drawer,
  Input,
  Select,
  Area,
  Check as Tick,
  Btn,
  Facts,
  Pill,
} from "./core";
import {
  HOUR,
  GEAR,
  METHODS,
  inIST,
  fromIST,
  dateKey,
  fmt,
  money,
  groupName,
  find,
  settings,
  conflict,
  availableRates,
  price,
} from "../lib/fleet.mjs";
const newCustomer = {
  name: "",
  phone: "",
  expiry: "",
  address: "",
  checked: false,
};
export default function NewBooking() {
  const { s, space, now, modal, save, sync, go, close, notice, requestScope } =
    useDesk();
  const startVal =
    modal.start || new Date(Math.ceil(now / 900000) * 900000).toISOString();
  const baseCar = modal.carId ? find(s.cars, modal.carId) : null;
  const uploads = useFileQueue();
  const [docs, setDocs] = useState({});
  const [v, setV] = useState({
    customerId: "",
    add: !s.customers.length,
    customer: { ...newCustomer },
    carId: baseCar?.id || "",
    rateId: baseCar ? availableRates(baseCar, space)[0]?.id || "" : "",
    start: inIST(startVal),
    end: inIST(modal.end || new Date(Date.parse(startVal) + 24 * HOUR)),
    pickupMode: "Scheduled",
    delivery: "Service point",
    point: "Madhapur",
    destination: "",
    discount: 0,
    discountReason: "",
    customGear: "",
    discountType: "Flat ₹",
    advanceLines: [{ method: "Cash", amount: "" }],
    customRate: null,
    deposit: 0,
    method: "UPI",
    deliveryFee: 0,
    notes: "",
    gear: { Tents: 0, Chairs: 0, Speakers: 0 },
  });
  const [step, setStep] = useState(0),
    [search, setSearch] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);

  async function clearPreviousSave() {
    setBusy(true);
    try {
      const p = await pendingRequest(requestScope);
      if (!p?.token) {
        setError("");
        return;
      }
      const out = await privateJSON(
        "/api/receipts?" +
          new URLSearchParams({ space, reference: p.token }),
      );
      if (out.status === "unconfirmed") {
        await privateJSON("/api/receipts", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ space, reference: p.token }),
        });
      }
      await clearRequest(requestScope, p.token);
      await sync();
      setError("");
      notice(
        out.status === "confirmed"
          ? "Previous save confirmed · you can submit now"
          : "Previous unsaved request cleared · tap Confirm reservation again",
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const upd = (k, val) => setV((old) => ({ ...old, [k]: val }));
  const cust = (k, val) =>
    setV((old) => ({ ...old, customer: { ...old.customer, [k]: val } }));
  const car = find(s.cars, v.carId),
    customer = find(s.customers, v.customerId),
    rates = availableRates(car, space),
    template = find(rates, v.rateId),
    rate = template && { ...template, ...v.customRate };
  const docKey = v.add ? "new" : v.customerId;
  const advance = v.advanceLines.reduce(
    (total, line) => total + Number(line.amount || 0),
    0,
  );
  const start = v.start ? fromIST(v.start) : null,
    end = v.end ? fromIST(v.end) : null,
    valid = start && end && end > start;
  const issue = valid && car ? conflict(s, car.id, start, end, "", now) : null;
  const blocked =
    valid && car && conflict(s, car.id, start, end, "", now, true);
  const available = valid
    ? s.cars.filter(
        (c) =>
          !conflict(s, c.id, start, end, "", now) &&
          availableRates(c, space).length,
      )
    : [];
  const offer = {
    ...settings(s).offer,
    active:
      settings(s).offer.active &&
      (!settings(s).offer.cars?.length ||
        settings(s).offer.cars.includes(v.carId)),
  };
  const quote = valid
    ? price(
        rate,
        start,
        end,
        offer,
        +v.discount,
        v.discountType,
        v.delivery === "Doorstep" ? +v.deliveryFee : 0,
        true,
      )
    : null;
  const chooseCar = (id) => {
    const selected = find(s.cars, id);
    setV((old) => ({
      ...old,
      carId: id,
      customRate: null,
      rateId: availableRates(selected, space)[0]?.id || "",
    }));
  };
  function pickRate(r) {
    setV((old) => ({
      ...old,
      rateId: r.id,
      customRate: null,
      end: old.start
        ? inIST(new Date(Date.parse(fromIST(old.start)) + r.hours * HOUR))
        : old.end,
    }));
  }
  function chooseMode(mode) {
    if (mode === "Instant") {
      const t = Date.now();
      setV((old) => ({
        ...old,
        pickupMode: mode,
        start: inIST(t),
        end: inIST(t + (rate?.hours || 24) * HOUR),
      }));
    } else upd("pickupMode", mode);
  }
  async function submit(e) {
    e.preventDefault();
    setError("");
    if (step === 0) {
      if (v.add ? !v.customer.name.trim() : !customer) {
        setError("Choose a customer or add their name.");
        return;
      }
      setStep(1);
      return;
    }
    if (step === 1) {
      if (!car || !rate || !valid || blocked) {
        setError(
          blocked
            ? "Resolve the vehicle conflict before continuing."
            : "Choose a vehicle, an eligible package and valid dates.",
        );
        return;
      }
      setStep(2);
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      if (v.advanceLines.some((l) => l.files?.length && !(+l.amount > 0)))
        throw Error(
          "Enter the advance amount for each attached payment photo or remove the photo.",
        );
      const result = await uploads.commit(
        () =>
          save("reserve", {
            ...v,
            start,
            end,
            advanceLines: v.advanceLines.map(({ method, amount }) => ({
              method,
              amount,
            })),
            newCustomer: v.add ? v.customer : null,
          }),
        (res) => [
          ...documentJobs(docs[docKey] || [], res.customerId),
          ...proofJobs(v.advanceLines, res.id, res.advanceIds),
        ],
      );
      notice(result.id + " reserved");
      go("booking/" + result.id);
    } catch (e2) {
      setError(e2.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Drawer title="New booking" sub="Booking desk" onClose={close} wide>
      <div className="wizard-tabs">
        {["Customer", "Vehicle & time", "Review & pay"].map((n, i) => (
          <button
            key={n}
            onClick={() => {
              if (i < step) {
                setStep(i);
                setError("");
              }
            }}
            disabled={busy || !!uploads.status || i > step}
            className={step === i ? "current" : step > i ? "done" : ""}
          >
            <span>{i < step ? <Check size={12} /> : i + 1}</span>
            {n}
          </button>
        ))}
      </div>
      <form className="drawer-form" onSubmit={submit}>
        <div
          className="form-content"
          key={step}
          inert={busy || !!uploads.status}
        >
          {step === 0 && (
            <>
              <h3>Who is renting?</h3>
              <div className="segmented stretch">
                <button
                  type="button"
                  className={!v.add ? "active" : ""}
                  onClick={() => upd("add", false)}
                >
                  Existing customer
                </button>
                <button
                  type="button"
                  className={v.add ? "active" : ""}
                  onClick={() => upd("add", true)}
                >
                  <Plus size={14} /> Add customer
                </button>
              </div>
              {v.add ? (
                <div className="form-grid">
                  <Input
                    label="Full name"
                    value={v.customer.name}
                    onChange={(e) => cust("name", e.target.value)}
                    required
                  />
                  <Input
                    type="tel"
                    label="Mobile number"
                    value={v.customer.phone}
                    onChange={(e) => cust("phone", e.target.value)}
                  />
                  <Input
                    wide
                    label="Current address"
                    value={v.customer.address}
                    onChange={(e) => cust("address", e.target.value)}
                  />
                  <Input
                    type="date"
                    label="Licence expiry (optional)"
                    value={v.customer.expiry}
                    onChange={(e) => cust("expiry", e.target.value)}
                  />
                  <Tick
                    checked={v.customer.checked}
                    onChange={(e) => cust("checked", e.target.checked)}
                  >
                    Valid original licence checked
                  </Tick>
                  {v.customer.expiry && v.customer.expiry < dateKey(now) && (
                    <div className="notice warn wide" role="status">
                      Licence expiry date ({v.customer.expiry}) has passed. You
                      can still save and continue.
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="search">
                    <Search size={17} />
                    <input
                      placeholder="Search customer or mobile"
                      aria-label="Search customer or mobile"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  <div className="picker-list">
                    {s.customers
                      .filter((c) =>
                        (c.name + " " + c.phone)
                          .toLowerCase()
                          .includes(search.toLowerCase()),
                      )
                      .map((c) => (
                        <button
                          type="button"
                          key={c.id}
                          className={v.customerId === c.id ? "picked" : ""}
                          onClick={() => upd("customerId", c.id)}
                        >
                          <span className="avatar light">{c.name[0]}</span>
                          <span>
                            <b>{c.name}</b>
                            <small>{c.phone || "Madhapur"}</small>
                          </span>
                          <Pill tone={c.checked ? "green" : "grey"}>
                            {c.checked ? "DL checked" : "DL pending"}
                          </Pill>
                        </button>
                      ))}
                  </div>
                </>
              )}
              {docKey && (
                <FilePicker
                  key={docKey}
                  files={docs[docKey]}
                  onChange={(files) => setDocs({ ...docs, [docKey]: files })}
                />
              )}
            </>
          )}
          {step === 1 && (
            <>
              <div className="summary-strip">
                <UserRound size={16} />
                {v.add ? v.customer.name : customer?.name}
              </div>
              <h3>Pickup and return</h3>
              <div className="segmented">
                <button
                  type="button"
                  className={v.pickupMode === "Scheduled" ? "active" : ""}
                  onClick={() => chooseMode("Scheduled")}
                >
                  Scheduled
                </button>
                <button
                  type="button"
                  className={v.pickupMode === "Instant" ? "active" : ""}
                  onClick={() => chooseMode("Instant")}
                >
                  Instant pickup
                </button>
              </div>
              <div className="form-grid">
                <Input
                  type="datetime-local"
                  label="Pickup time · IST"
                  value={v.start}
                  onChange={(e) => upd("start", e.target.value)}
                  required
                />
                <Input
                  type="datetime-local"
                  label="Return time · IST"
                  value={v.end}
                  onChange={(e) => upd("end", e.target.value)}
                  required
                />
              </div>
              <Select
                label="Exact vehicle"
                value={v.carId}
                onChange={(e) => chooseCar(e.target.value)}
                required
              >
                <option value="">Select a car</option>
                {s.cars.map((c) => (
                  <option key={c.id} value={c.id}>
                    {groupName(c)}
                    {c.plate ? " · " + c.plate : ""}
                  </option>
                ))}
              </Select>
              {car && (
                <>
                  <h4>Kilometre package</h4>
                  <div className="rate-options">
                    {rates.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        className={v.rateId === r.id ? "picked" : ""}
                        onClick={() => pickRate(r)}
                      >
                        <b>{r.label}</b>
                        <strong>{money(r.base)}</strong>
                        <small>
                          {r.km} km · {money(r.extra)}/extra km
                        </small>
                      </button>
                    ))}
                  </div>
                  {template && (
                    <details className="inline-details">
                      <summary>Customise this booking’s package</summary>
                      <div className="form-grid">
                        {[
                          ["km", "Included kilometres"],
                          ["base", "Package price (₹)"],
                          ["extra", "Extra kilometre price (₹/km)"],
                        ].map(([key, label]) => (
                          <Input
                            key={key}
                            label={label}
                            type="number"
                            min="0"
                            step={key === "km" ? "1" : ".01"}
                            required
                            value={rate[key]}
                            onChange={(e) =>
                              upd("customRate", {
                                ...rate,
                                [key]: e.target.value,
                              })
                            }
                          />
                        ))}
                      </div>
                    </details>
                  )}
                  {!rates.length && (
                    <div className="notice warn">
                      The owner needs to confirm a live package for this
                      vehicle.
                    </div>
                  )}
                </>
              )}
              {issue && (
                <div className="notice warn">
                  <b>
                    {blocked
                      ? "Service block"
                      : "Overlapping booking permitted"}{" "}
                    · {(blocked || issue).label}
                  </b>
                  <div>Available alternatives</div>
                  <div className="chips">
                    {available.slice(0, 4).map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => chooseCar(c.id)}
                      >
                        {groupName(c)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="form-grid">
                <Select
                  label="Pickup method"
                  value={v.delivery}
                  options={["Service point", "Doorstep"]}
                  onChange={(e) => upd("delivery", e.target.value)}
                />
                <Input
                  label={
                    v.delivery === "Doorstep"
                      ? "Doorstep address"
                      : "Service point"
                  }
                  value={v.point}
                  onChange={(e) => upd("point", e.target.value)}
                  required
                />
                <Input
                  label="Destination / outstation"
                  wide
                  value={v.destination}
                  onChange={(e) => upd("destination", e.target.value)}
                  placeholder="e.g. Hyderabad to Srisailam"
                />
                {v.delivery === "Doorstep" && (
                  <Input
                    label="Delivery charge (₹)"
                    type="number"
                    min="0"
                    value={v.deliveryFee}
                    onChange={(e) => upd("deliveryFee", e.target.value)}
                  />
                )}
              </div>
              <details className="inline-details">
                <summary>Trip accessories</summary>
                <div className="form-grid">
                  {GEAR.map((name) => (
                    <Input
                      key={name}
                      label={name}
                      type="number"
                      value={v.gear[name]}
                      min="0"
                      onChange={(e) =>
                        setV((old) => ({
                          ...old,
                          gear: { ...old.gear, [name]: Number(e.target.value) },
                        }))
                      }
                    />
                  ))}
                  <Area
                    label="Other accessories / notes (optional)"
                    placeholder="Add anything now or later"
                    value={v.customGear}
                    onChange={(e) => upd("customGear", e.target.value)}
                  />
                </div>
              </details>
            </>
          )}
          {step === 2 && quote && (
            <>
              <div className="summary-strip">
                <CarFront size={18} />
                <b>{groupName(car)}</b>
                <span>{v.add ? v.customer.name : customer?.name}</span>
              </div>
              <Facts
                entries={[
                  ["Pickup", fmt(start)],
                  ["Expected return", fmt(end)],
                  ["Package", rate.label + " · " + rate.km + " km"],
                  ["Excess kilometre", money(rate.extra) + "/km"],
                ]}
              />
              <h3>Quote and payment</h3>
              <div className="form-grid">
                <Select
                  label="Discount type"
                  options={["Flat ₹", "Percent"]}
                  value={v.discountType}
                  onChange={(e) => upd("discountType", e.target.value)}
                />
                <Input
                  label="Discount"
                  min="0"
                  step=".01"
                  type="number"
                  value={v.discount}
                  onChange={(e) => upd("discount", e.target.value)}
                />
                <Input
                  wide
                  label="Reason for discount (optional)"
                  value={v.discountReason}
                  onChange={(e) => upd("discountReason", e.target.value)}
                />
                <PaymentLines
                  label="Rental advance"
                  lines={v.advanceLines}
                  onChange={(rows) => upd("advanceLines", rows)}
                  allowZero
                />
                <Input
                  label="Refundable deposit (₹)"
                  step=".01"
                  type="number"
                  min="0"
                  value={v.deposit}
                  onChange={(e) => upd("deposit", e.target.value)}
                />
                <Select
                  label="Deposit payment method"
                  value={v.method}
                  options={METHODS}
                  onChange={(e) => upd("method", e.target.value)}
                />
              </div>
              <section className="quote-box">
                <h4>Itemised quote</h4>
                <Facts
                  entries={[
                    [
                      "Rental · " + quote.units + " × " + rate.label,
                      money(quote.rent),
                    ],
                    ["Included distance", quote.km + " km"],
                    ...(quote.free
                      ? [["Offer", quote.free + " free day(s) · " + offer.fuel]]
                      : []),
                    ["Discount applied", "− " + money(quote.discount)],
                    ["Delivery", money(quote.delivery)],
                    ["Estimated rental total", money(quote.total)],
                    [
                      quote.total < advance
                        ? "Rental credit"
                        : "Balance after advance",
                      money(Math.abs(quote.total - advance)),
                    ],
                    ["Refundable security", money(v.deposit)],
                  ]}
                />
              </section>
              <Area
                label="Booking notes"
                value={v.notes}
                onChange={(e) => upd("notes", e.target.value)}
              />
            </>
          )}
        </div>
        <footer>
          {uploads.status && (
            <div className="upload-loader" role="status" aria-live="polite">
              <LoaderCircle size={16} className="hc-spin" />
              <span>{uploads.status}</span>
            </div>
          )}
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
                    Clear previous save &amp; retry
                  </button>
                </>
              )}
            </p>
          )}
          <div className="actions">
            {uploads.status ? (
              <Btn
                disabled={busy}
                onClick={() => {
                  const savedId = uploads.skipRemaining();
                  if (savedId) go("booking/" + savedId);
                  else close();
                }}
              >
                Skip &amp; open booking
              </Btn>
            ) : (
              <Btn
                disabled={busy}
                onClick={() => (step ? setStep(step - 1) : close())}
              >
                {step ? "Back" : "Cancel"}
              </Btn>
            )}
            <Btn
              type="submit"
              kind="primary"
              disabled={busy}
              icon={busy ? LoaderCircle : undefined}
            >
              {uploads.status
                ? busy
                  ? "Uploading…"
                  : "Retry remaining files"
                : busy
                  ? "Reserving…"
                  : step === 2
                    ? "Confirm reservation"
                    : "Continue"}
            </Btn>
          </div>
        </footer>
      </form>
    </Drawer>
  );
}
