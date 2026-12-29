"use client";
import React, { useState } from "react";
import {
  FileText,
  KeyRound,
  Undo2,
  Phone,
  MessageCircle,
  CalendarPlus,
  ChevronLeft,
  Copy,
  Pencil,
  LoaderCircle,
} from "lucide-react";
import {
  useDesk,
  Btn,
  Panel,
  Pill,
  PageTitle,
  Empty,
  Drawer,
  Form,
  Input,
  Area,
  Select,
  Check as Tick,
  Facts,
  Line,
  PrintButton,
} from "./core";
import {
  BookingEditor,
  History,
  Overlap,
  Extension,
  CustomSecurity,
  PriceFields,
  withPrices,
  startingPrices,
} from "./Edits";
import { FullExport } from "./FullExport";
import PaymentLines from "./PaymentLines";
import NewBooking from "./NewBooking";
import { ShareInvoice } from "./ShareInvoice";
import { Attachments, useFileQueue, proofJobs } from "./Files";
import {
  find,
  groupName,
  carOf,
  customerOf,
  displayStatus,
  bill,
  money,
  fmt,
  ITEMS,
  CHARGES,
  METHODS,
  GEAR,
  dateKey,
} from "../lib/fleet.mjs";
import { can } from "../lib/commands.mjs";

function PaymentProof({ b, id }) {
  return (
    <details className="inline-details">
      <summary>
        Payment screenshot
        {b.media.some((m) => m.paymentId === id) ? " · attached" : ""}
      </summary>
      <Attachments b={b} kind="Payment screenshot" paymentId={id} allow />
    </details>
  );
}
function Invoice({ b, result }) {
  const q = bill(b, result === undefined ? b.returned : result);
  const returned = result === undefined ? b.returned : result;
  return (
    <div className="invoice-lines">
      <div>
        <span>
          Base rental · {q.units} × {b.rate.label}
        </span>
        <b>{money(q.rent)}</b>
      </div>
      {q.discount > 0 && (
        <div>
          <span>Rent discount</span>
          <b>− {money(q.discount)}</b>
        </div>
      )}
      <div>
        <span>Included distance</span>
        <b>{q.km} km</b>
      </div>
      {returned && (
        <>
          <div>
            <span>Distance driven</span>
            <b>{q.distance} km</b>
          </div>
          <div>
            <span>
              Excess · {q.excess} km × {money(b.rate.extra)}
            </span>
            <b>{money(q.excessFee)}</b>
          </div>
        </>
      )}
      {q.delivery > 0 && (
        <div>
          <span>Doorstep delivery</span>
          <b>{money(q.delivery)}</b>
        </div>
      )}
      {Object.entries(returned?.charges || {})
        .filter(([, n]) => n > 0)
        .map(([k, n]) => (
          <div key={k}>
            <span>{k}</span>
            <b>{money(n)}</b>
          </div>
        ))}
      <div className="invoice-total">
        <span>{returned ? "Invoice total" : "Estimated rental total"}</span>
        <b>{money(q.total)}</b>
      </div>
      <div>
        <span>Rental payments received</span>
        <b>− {money(q.paid)}</b>
      </div>
      <div className="balance">
        <span>{q.due < 0 ? "Rental credit" : "Balance due"}</span>
        <strong>{money(Math.abs(q.due))}</strong>
      </div>
      {q.free > 0 && (
        <small>
          {q.free} complimentary day(s) · {b.offer.fuel}
        </small>
      )}
    </div>
  );
}
function PrintRecords({ b }) {
  const { s } = useDesk(),
    cust = customerOf(s, b),
    car = carOf(s, b);
  return (
    <div className="print-records">
      <section id="print-invoice">
        <h1>Happy Cars Hyderabad</h1>
        <p>Madhapur · Self-drive rentals</p>
        <h2>
          {b.returned ? "Rental invoice" : "Rental estimate"} · {b.id}
        </h2>
        <Facts
          entries={[
            ["Customer", cust.name],
            ["Vehicle", groupName(car) + " · " + car.plate],
            ["Pickup", fmt(b.handover?.at || b.start)],
            ["Return", fmt(b.returned?.at || b.end)],
            [
              "Odometer out / in",
              (b.handover?.odo ?? "—") +
                " / " +
                (b.returned?.odo ?? "—") +
                " km",
            ],
          ]}
        />
        <Invoice b={b} />
        <p>
          Refundable cash security held separately · {money(bill(b).deposit)}
        </p>
        <h3>Rental payments</h3>
        {b.payments.map((p) => (
          <p key={p.id}>
            {fmt(p.at)} · {p.method} · {money(p.amount)} · {p.by}
          </p>
        ))}
      </section>
      <section id="print-custody">
        <h1>Happy Cars Hyderabad</h1>
        <h2>Physical security receipt · {b.id}</h2>
        <p>Madhapur · {cust.name}</p>
        {b.custody && (
          <>
            <Facts
              entries={[
                ...(b.custody.bike
                  ? [["Vehicle registration", b.custody.bike]]
                  : []),
                ...(b.custody.year ? [["Year", b.custody.year]] : []),
                ...(b.custody.location
                  ? [["Parking", b.custody.location]]
                  : []),
                ["Rental vehicle", groupName(car)],
              ]}
            />
            {!b.custody.items.some((i) => !i.voided) && (
              <p>No physical security items received.</p>
            )}
            {b.custody.items
              .filter((i) => !i.voided)
              .map((i) => (
                <p key={i.label}>
                  <b>{i.label}</b>
                  <br />
                  Received by {i.receivedBy} · {fmt(i.receivedAt)}
                  <br />
                  {i.releasedAt
                    ? "Released to " +
                      i.to +
                      " by " +
                      i.releasedBy +
                      " · " +
                      fmt(i.releasedAt)
                    : "Held at Madhapur"}
                </p>
              ))}
          </>
        )}
      </section>
    </div>
  );
}
function Security({ b }) {
  const { open, user } = useDesk(),
    held = b.custody?.items.filter((i) => !i.voided && !i.releasedAt) || [];
  return (
    <Panel
      title="Physical security"
      action={
        b.custody && <PrintButton area="custody">Print receipt</PrintButton>
      }
    >
      {!b.custody ? (
        <Empty
          title="Custody starts at handover"
          detail="The receipt lists each vehicle, document or other valuable received."
        />
      ) : (
        <>
          <Facts
            entries={[
              [
                "Security vehicle",
                [b.custody.bike, b.custody.year].filter(Boolean).join(" · ") ||
                  (b.custody.items.some((i) => i.label === "Vehicle")
                    ? "Registration not provided"
                    : "—"),
              ],
              ["Parking location", b.custody.location],
            ]}
          />
          {b.custody.items.map((i) => (
            <Line
              key={i.label}
              title={i.label}
              detail={
                i.releasedAt
                  ? "Released to " +
                    i.to +
                    " by " +
                    i.releasedBy +
                    " · " +
                    fmt(i.releasedAt)
                  : "Received by " + i.receivedBy + " · " + fmt(i.receivedAt)
              }
              right={
                <Pill>
                  {i.voided
                    ? "Entered in error"
                    : i.releasedAt
                      ? "Released"
                      : "Held"}
                </Pill>
              }
            />
          ))}
          {b.status === "Completed" &&
            held.length > 0 &&
            can(user.role, "release") && (
              <div className="panel-action">
                <Btn
                  kind="primary"
                  icon={KeyRound}
                  onClick={() => open("release", { id: b.id })}
                >
                  Release security
                </Btn>
              </div>
            )}
        </>
      )}
    </Panel>
  );
}
export function BookingDetail() {
  const { s, route, go, open, user, now } = useDesk();
  const b = find(s.bookings, route.id);
  const [tab, setTab] = useState(route.params.tab || "Overview");
  if (!b)
    return (
      <Empty title="Booking unavailable">
        <Btn onClick={() => go("bookings")}>Open bookings</Btn>
      </Empty>
    );
  const c = carOf(s, b),
    cust = customerOf(s, b),
    q = bill(b),
    canOp = (t) => can(user.role, t),
    act = (t) => open(t, { id: b.id }),
    editPricing = () =>
      open("correct", { id: b.id, focus: "Package, price & discount" });
  return (
    <>
      <button className="back" onClick={() => go("bookings")}>
        <ChevronLeft size={16} /> Bookings
      </button>
      <PageTitle
        title={b.id}
        detail={groupName(c) + " · " + cust.name}
        action={
          <div className="actions">
            <Pill>{displayStatus(b, now)}</Pill>
            {(b.editedAt || cust.editedAt) && <Pill tone="grey">Edited</Pill>}
            {canOp("correct") && (
              <>
                <Btn onClick={() => act("correct")}>Edit booking</Btn>
                {["Ongoing", "Completed"].includes(b.status) && (
                  <Btn icon={Pencil} onClick={editPricing}>
                    Edit pricing
                  </Btn>
                )}
              </>
            )}
            {canOp("media") && canOp("paymentProof") && (
              <Btn onClick={() => act("fullExport")}>Export full PDF</Btn>
            )}
            {b.status === "Reserved" && canOp("handover") && (
              <Btn
                kind="primary"
                icon={KeyRound}
                onClick={() => act("handover")}
              >
                Confirm handover
              </Btn>
            )}
            {b.status === "Ongoing" && canOp("return") && (
              <Btn kind="primary" icon={Undo2} onClick={() => act("return")}>
                Return & bill
              </Btn>
            )}
            {b.status === "Completed" && (
              <>
                <ShareInvoice booking={b} />
                <PrintButton area="invoice">Print invoice</PrintButton>
              </>
            )}
          </div>
        }
      />
      <Overlap b={b} />
      <div className="summary-cards">
        {[
          ["Rental total", money(q.total)],
          ["Rental payments", money(q.paid)],
          [q.due < 0 ? "Rental credit" : "Balance due", money(Math.abs(q.due))],
          ["Cash security held", money(q.deposit)],
        ].map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <b>{v}</b>
          </div>
        ))}
      </div>
      <div className="tabs">
        {[
          "Overview",
          "Inspections",
          "Security",
          "Bill & payments",
          ...(["Owner", "Booking desk"].includes(user.role) ? ["History"] : []),
        ].map((k) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={tab === k ? "current" : ""}
          >
            {k}
          </button>
        ))}
      </div>
      {tab === "History" && <History b={b} />}
      {tab === "Overview" && (
        <>
          <div className="two-panels">
            <Panel title="Reservation">
              <Facts
                entries={[
                  ["Customer", cust.name],
                  ["Mobile", cust.phone || "Not entered"],
                  [
                    "Licence check",
                    cust.checked
                      ? "Original checked · " + (cust.expiry || "")
                      : "Pending",
                  ],
                  [
                    "Vehicle",
                    <button
                      key={c.id}
                      className="text-btn"
                      onClick={() => go("car/" + c.id)}
                    >
                      {groupName(c)}
                    </button>,
                  ],
                  ["Registration", c.plate || "Pending"],
                  ["Package", b.rate.label + " · " + b.rate.km + " km"],
                  [
                    "Saved rate",
                    money(b.rate.base) +
                      " · " +
                      money(b.rate.extra) +
                      "/extra km",
                  ],
                  ["Created by", b.creator],
                  ["Created at", fmt(b.created)],
                ]}
              />
            </Panel>
            <Panel title="Trip">
              <Facts
                entries={[
                  ["Pickup", fmt(b.start) + " · " + b.pickupMode],
                  ["Expected return", fmt(b.end)],
                  ["Actual return", fmt(b.returned?.at)],
                  ["Pickup point", b.point + " · " + b.delivery],
                  ["Destination", b.destination || "—"],
                  [
                    "Odometer out / in",
                    (b.handover?.odo ?? "—") + " / " + (b.returned?.odo ?? "—"),
                  ],
                  [
                    "Accessories booked",
                    GEAR.filter((k) => b.gear?.[k])
                      .map((k) => k + " × " + b.gear[k])
                      .join(", ") || "None",
                  ],
                  ["Other accessories", b.customGear || "—"],
                  ["Discount reason", b.discountReason || "—"],
                  ...(b.handover && canOp("media")
                    ? [
                        ["Reference 1", b.handover.reference1 || "—"],
                        ["Reference 2", b.handover.reference2 || "—"],
                      ]
                    : []),
                  ["Notes", b.notes || "—"],
                ]}
              />
            </Panel>
          </div>
          <div className="toolbar actions">
            <Btn icon={MessageCircle} onClick={() => act("message")}>
              WhatsApp summary
            </Btn>
            {cust.phone && (
              <a className="btn secondary" href={"tel:" + cust.phone}>
                <Phone size={15} />
                Call customer
              </a>
            )}
            {["Ongoing", "Reserved"].includes(b.status) && canOp("extend") && (
              <Btn icon={CalendarPlus} onClick={() => act("extend")}>
                Extend booking
              </Btn>
            )}
            {b.status === "Reserved" && canOp("cancel") && (
              <Btn onClick={() => act("cancel")}>Cancel reservation</Btn>
            )}
            <a
              className="btn secondary"
              href="/assets/rental-agreement.pdf"
              target="_blank"
              rel="noreferrer"
            >
              <FileText size={16} /> A4 agreement
            </a>
          </div>
          {b.returned && (
            <Panel
              title="Final invoice"
              action={
                <div className="actions">
                  {canOp("correct") && (
                    <Btn icon={Pencil} onClick={editPricing}>
                      Edit pricing
                    </Btn>
                  )}
                  <PrintButton area="invoice" />
                </div>
              }
            >
              <Invoice b={b} />
            </Panel>
          )}
          <Panel title="Booking activity">
            {b.history
              .slice()
              .reverse()
              .map((x, i) => (
                <Line key={i} title={x.event} detail={x.by} right={fmt(x.at)} />
              ))}
          </Panel>
        </>
      )}
      {tab === "Inspections" && (
        <>
          {canOp("media") && (
            <Panel
              title={cust.name + " · documents"}
              action={
                <Btn onClick={() => open("customer", { id: cust.id })}>
                  Edit customer
                </Btn>
              }
            >
              <Attachments b={cust} kind="Customer document" allow />
            </Panel>
          )}
          <div className="two-panels">
            {[
              ["Pickup", b.handover, "Pickup evidence"],
              ["Return", b.returned, "Return evidence"],
            ].map(([title, x, kind]) => (
              <Panel key={title} title={title + " inspection"}>
                {x ? (
                  <Facts
                    entries={[
                      ["Recorded", fmt(x.at) + " · " + x.by],
                      ["Odometer", x.odo + " km"],
                      x.fuelRangeKm != null
                        ? ["Fuel range", x.fuelRangeKm + " km"]
                        : ["Fuel level (previous record)", x.fuel],
                      ...(x.licenceChecked !== undefined
                        ? [
                            [
                              "Original licence",
                              x.licenceChecked
                                ? "Checked at handover"
                                : "Not checked at handover",
                            ],
                          ]
                        : []),
                      ["Accessories", x.accessories || "—"],
                      ["Condition", x.damage || "—"],
                      ["Acknowledged by", x.ack],
                    ]}
                  />
                ) : (
                  <div className="panel-padding muted">Pending inspection</div>
                )}
                {title === "Pickup" && canOp("media") && (
                  <Attachments b={b} kind="Pickup fuel range" allow />
                )}
                <Attachments
                  key={b.id + kind}
                  b={b}
                  kind={kind}
                  allow={canOp("media")}
                />
              </Panel>
            ))}
          </div>
          <Panel
            title="Rental agreement"
            action={
              <a
                className="text-btn"
                href="/assets/rental-agreement.pdf"
                target="_blank"
                rel="noreferrer"
              >
                Open blank A4
              </a>
            }
          >
            {b.handover && canOp("media") && (
              <div className="panel-padding">
                <Btn
                  onClick={() =>
                    open("correct", { id: b.id, focus: "Handover" })
                  }
                >
                  {b.handover.agreement ? "Edit" : "Add"} signed paper reference
                </Btn>
                {!b.handover.agreement &&
                  !b.media.some(
                    (m) => m.kind === "Signed agreement" && !m.archived,
                  ) && <Pill>Agreement pending</Pill>}
              </div>
            )}
            {b.handover?.agreement && (
              <Line
                title="Signed paper-file reference"
                detail={b.handover.agreement}
              />
            )}
            <Attachments
              key={b.id + "agreement"}
              b={b}
              kind="Signed agreement"
              allow={canOp("media")}
            />
          </Panel>
        </>
      )}
      {tab === "Security" && (
        <>
          <Security b={b} />
          <Panel title="Refundable cash security">
            <Facts entries={[["Cash held", money(q.deposit)]]} />
            <div className="panel-action actions">
              {canOp("deposit") && b.status !== "Cancelled" && (
                <Btn onClick={() => act("deposit")}>Record deposit</Btn>
              )}
              {q.deposit > 0 && canOp("refund") && (
                <Btn onClick={() => act("refund")}>Record refund</Btn>
              )}
              {q.deposit > 0 &&
                q.due > 0 &&
                b.status === "Completed" &&
                canOp("applyDeposit") && (
                  <Btn onClick={() => act("applyDeposit")}>
                    Apply to invoice
                  </Btn>
                )}
            </div>
            {b.deposits.map((x) => (
              <div key={x.id}>
                <Line
                  title={x.type + " · " + money(x.amount)}
                  detail={x.method + " · " + x.by + " · " + x.note}
                  right={fmt(x.at)}
                />
                {canOp("paymentProof") && <PaymentProof b={b} id={x.id} />}
              </div>
            ))}
          </Panel>
        </>
      )}
      {tab === "Bill & payments" && (
        <>
          <Panel
            title={b.returned ? "Final invoice" : "Rental estimate"}
            action={
              <div className="actions">
                {canOp("correct") && (
                  <Btn icon={Pencil} onClick={editPricing}>
                    Edit pricing
                  </Btn>
                )}
                <PrintButton area="invoice" />
              </div>
            }
          >
            <Invoice b={b} />
          </Panel>
          <Panel
            title="Rental payments"
            action={
              q.due < 0 && canOp("rentalRefund") ? (
                <Btn onClick={() => act("rentalRefund")}>
                  Refund rental credit
                </Btn>
              ) : (
                q.due > 0 &&
                b.status !== "Cancelled" &&
                canOp("payment") && (
                  <Btn onClick={() => act("payment")}>Add payment</Btn>
                )
              )
            }
          >
            {b.payments.length ? (
              b.payments.map((x) => (
                <div key={x.id}>
                  <Line
                    key={x.id}
                    title={money(x.amount) + " · " + x.method}
                    detail={x.note + " · " + x.by}
                    right={fmt(x.at)}
                  />
                  {canOp("paymentProof") && <PaymentProof b={b} id={x.id} />}
                </div>
              ))
            ) : (
              <Empty title="No rental payments recorded" />
            )}
          </Panel>
        </>
      )}
      <PrintRecords b={b} />
    </>
  );
}
function Handover({ b }) {
  const { s, now, save, close, notice } = useDesk(),
    c = carOf(s, b),
    cust = customerOf(s, b),
    q = bill(b),
    pastBooking = Date.parse(b.end) <= now;
  const [hasVehicle, setVehicle] = useState(false),
    [customItems, setCustomItems] = useState([]);
  return (
    <Form
      submit="Confirm car out"
      onSubmit={async (p, f) => {
        await save("handover", {
          ...p,
          customItems,
          bookingId: b.id,
          items: f.getAll("items"),
          checked: f.has("checked"),
        });
        close();
        notice("Handover saved · vehicle on trip");
      }}
    >
      <section className="quote-box">
        <h4>Rental &amp; advance</h4>
        <Facts
          entries={[
            ["Estimated rental total", money(q.total)],
            ["Rental advance paid", money(q.paid)],
            [
              q.due < 0 ? "Rental credit" : "Balance due",
              money(Math.abs(q.due)),
            ],
            ["Refundable security held", money(q.deposit)],
          ]}
        />
      </section>
      <h3>Customer documents & references</h3>
      <Attachments b={cust} kind="Customer document" allow />
      {cust.expiry && cust.expiry < dateKey(now) && (
        <div className="notice warn" role="status">
          Customer licence expired on {cust.expiry}. Handover is still
          permitted.
        </div>
      )}
      <Tick name="checked">Valid original licence checked</Tick>
      <div className="form-grid">
        <Input
          name="reference1"
          type="tel"
          label="Reference 1 · phone"
          placeholder="Contact number"
        />
        <Input
          name="reference2"
          type="tel"
          label="Reference 2 · phone"
          placeholder="Contact number"
        />
      </div>
      <h3>Physical security</h3>
      <p>
        Select only the items received. Leave the boxes empty if nothing was
        collected.
      </p>
      <div className="checks">
        {ITEMS.map((k) => (
          <Tick
            key={k}
            name="items"
            value={k}
            onChange={
              k === "Vehicle" ? (e) => setVehicle(e.target.checked) : undefined
            }
          >
            {k} received
          </Tick>
        ))}
      </div>
      {hasVehicle && (
        <div className="form-grid">
          <Input label="Vehicle registration (optional)" name="bike" />
          <Input
            label="Parking location (optional)"
            name="parking"
            placeholder="Madhapur"
          />
        </div>
      )}
      <CustomSecurity items={customItems} setItems={setCustomItems} />
      <h3>Pickup inspection</h3>
      <div className="form-grid">
        <Input
          name="odo"
          label="Odometer out (km)"
          type="number"
          min={pastBooking ? 0 : c.odo}
          defaultValue={c.odo}
          required
        />
        <Input
          type="number"
          min="0"
          step="1"
          name="fuelRangeKm"
          label="Pickup fuel range (km)"
          required
        />
        <Area
          name="accessories"
          label="Keys and accessories"
          defaultValue="Vehicle keys, spare wheel and toolkit"
        />
        <Area
          name="damage"
          label="Existing damage / condition"
          placeholder="Record marks already present"
        />
      </div>
      <Attachments b={b} kind="Pickup fuel range" allow />
      <Attachments key={b.id + "pickup"} b={b} kind="Pickup evidence" allow />
      <h3>Agreement and acknowledgement</h3>
      <a
        className="text-btn"
        href="/assets/rental-agreement.pdf"
        target="_blank"
        rel="noreferrer"
      >
        <FileText size={16} /> Open Happy Cars A4 agreement
      </a>
      <Attachments
        key={b.id + "agreement"}
        b={b}
        kind="Signed agreement"
        allow
      />
      <Input
        label="Signed paper-file reference (optional)"
        name="agreement"
        hint="You can add or change the reference or signed file later under Inspections."
      />
      <Input label="Customer acknowledgement · name" name="ack" required />
    </Form>
  );
}
function ReturnCar({ b }) {
  const { save, close, notice } = useDesk();
  const [previous] = useState(() => startingPrices(b));
  const [pricing, setPricing] = useState(previous);
  const [odo, setOdo] = useState(""),
    [charges, setCharges] = useState({});
  const q = bill(b);
  const draft = { odo: Number(odo || b.handover.odo), charges };
  return (
    <Form
      submit="Confirm return & invoice"
      onSubmit={async (p) => {
        await save("return", {
          ...p,
          bookingId: b.id,
          odo,
          charges,
          pricing,
          previous,
        });
        close();
        notice("Return posted · invoice saved");
      }}
    >
      <section className="quote-box">
        <h4>Rental advance &amp; security</h4>
        <Facts
          entries={[
            ["Rental advance paid", money(q.paid)],
            ["Refundable security held", money(q.deposit)],
          ]}
        />
      </section>
      <h3>Return inspection</h3>
      <div className="form-grid">
        <Input
          label="Odometer in (km)"
          type="number"
          min={b.handover.odo}
          value={odo}
          placeholder={"At least " + b.handover.odo}
          onChange={(e) => setOdo(e.target.value)}
          required
        />
        <Input
          type="number"
          min="0"
          step="1"
          name="fuelRangeKm"
          label="Return fuel range (km)"
          required
        />
        <Area name="accessories" label="Returned accessories" />
        <Area name="damage" label="New damage / condition" />
      </div>
      <div className="evidence-pair">
        <Attachments key={b.id + "pickup"} b={b} kind="Pickup evidence" />
        <Attachments key={b.id + "return"} b={b} kind="Return evidence" allow />
      </div>
      <PriceFields value={pricing} onChange={setPricing} />
      <h3>Additional charges</h3>
      <div className="form-grid">
        {CHARGES.map((k) => (
          <Input
            key={k}
            type="number"
            step=".01"
            min="0"
            label={k + " (₹)"}
            value={charges[k] ?? ""}
            placeholder="0"
            onChange={(e) =>
              setCharges((old) => ({ ...old, [k]: e.target.value }))
            }
          />
        ))}
      </div>
      <div className="form-grid">
        <Select
          name="disposition"
          label="Vehicle after inspection"
          options={["Available", "Cleaning", "Maintenance"]}
        />
        <Input name="ack" label="Return acknowledged by" required />
      </div>
      <section className="quote-box">
        <h4>Final bill preview</h4>
        <Invoice b={withPrices(b, pricing)} result={draft} />
      </section>
    </Form>
  );
}
function Message({ b }) {
  const { s, notice } = useDesk(),
    c = carOf(s, b),
    cust = customerOf(s, b),
    q = bill(b);
  const [kind, setKind] = useState(
      b.status === "Completed" ? "Final bill" : "Confirmation",
    ),
    [lang, setLang] = useState("English"),
    [editedText, setDraft] = useState(null);
  function defaultText() {
    const en = {
      Confirmation:
        "Your " +
        groupName(c) +
        " is reserved from " +
        fmt(b.start) +
        " until " +
        fmt(b.end) +
        ". Pickup: " +
        b.point +
        ".",
      "Required originals":
        "Please bring your original driving licence and the security items agreed with Happy Cars.",
      Pickup:
        "Your " +
        groupName(c) +
        " pickup is at " +
        b.point +
        " on " +
        fmt(b.start) +
        ".",
      "Return reminder":
        "Your " +
        groupName(c) +
        " is due back at " +
        fmt(b.end) +
        ". Please update the desk if your plans change.",
      Extension:
        "Your recorded return time is " +
        fmt(b.end) +
        ". Contact us to check an extension.",
      "Final bill":
        "Your trip total is " +
        money(q.total) +
        ". We have received " +
        money(q.paid) +
        ". Balance due: " +
        money(q.due) +
        ".",
      "Security release": b.custody?.items.every(
        (i) => i.voided || i.releasedAt,
      )
        ? "Your physical security items have been returned. Your custody receipt is available from the desk."
        : "Please contact the Madhapur desk to arrange release of your security items.",
    };
    const te = {
      Confirmation:
        groupName(c) +
        " mee kosam reserve chesam. Pickup " +
        b.point +
        " lo " +
        fmt(b.start) +
        ". Return " +
        fmt(b.end) +
        ".",
      "Required originals":
        "Mee original driving licence, manam maatladukunna security items teesukoni randi.",
      Pickup:
        "Mee " +
        groupName(c) +
        " pickup " +
        fmt(b.start) +
        " ki " +
        b.point +
        " lo undi.",
      "Return reminder":
        "Mee car return time " +
        fmt(b.end) +
        ". Plan change ayithe desk ki cheppandi.",
      Extension:
        "Mee return time " +
        fmt(b.end) +
        ". Extension kaavalante availability check chestam.",
      "Final bill":
        "Mee trip total " +
        money(q.total) +
        ". " +
        money(q.paid) +
        " receive chesam. Balance " +
        money(q.due) +
        ".",
      "Security release": b.custody?.items.every(
        (i) => i.voided || i.releasedAt,
      )
        ? "Mee security items return chesam. Receipt desk daggara undi."
        : "Security items release kosam Madhapur desk ni contact cheyandi.",
    };
    return (
      "Hi " +
      cust.name +
      ", " +
      (lang === "English" ? en : te)[kind] +
      "\nHappy Cars Hyderabad · " +
      b.id
    );
  }
  const draft = editedText ?? defaultText();
  const number = cust.phone?.replace(/\D/g, "") || "";
  return (
    <div className="form-content">
      <div className="form-grid">
        <Select
          label="Language"
          options={["English", "Telugu · English letters"]}
          value={lang}
          onChange={(e) => {
            setLang(e.target.value);
            setDraft(null);
          }}
        />
        <Select
          label="Template"
          options={[
            "Confirmation",
            "Required originals",
            "Pickup",
            "Return reminder",
            "Extension",
            "Final bill",
            "Security release",
          ]}
          value={kind}
          onChange={(e) => {
            setKind(e.target.value);
            setDraft(null);
          }}
        />
      </div>
      <Area
        label="Message preview"
        rows={7}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <div className="actions">
        <Btn
          icon={Copy}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(draft);
              notice("Message copied");
            } catch {
              notice("Select the message text to copy it");
            }
          }}
        >
          Copy
        </Btn>
        <a
          className="btn primary"
          href={
            "https://wa.me/" +
            (number.length === 10 ? "91" + number : number) +
            "?text=" +
            encodeURIComponent(draft)
          }
          target="_blank"
          rel="noreferrer"
        >
          <MessageCircle size={16} /> Open WhatsApp
        </a>
      </div>
    </div>
  );
}
export function BookingDialog() {
  const { s, modal, close, save, notice } = useDesk();
  const uploads = useFileQueue();
  const [lines, setLines] = useState([{ amount: "", method: "Cash" }]);
  if (modal.type === "newBooking") return <NewBooking />;
  const b = find(s.bookings, modal.id);
  if (!b) return null;
  const t = modal.type,
    q = bill(b);
  const titles = {
    fullExport: "Export full booking PDF",
    correct: "Edit booking",
    handover: "Handover · car out",
    return: "Return & bill",
    release: "Release physical security",
    extend: "Extend booking",
    cancel: "Cancel reservation",
    payment: "Record rental payment",
    rentalRefund: "Refund rental credit",
    deposit: "Collect refundable deposit",
    refund: "Record deposit refund",
    applyDeposit: "Apply deposit to invoice",
    message: "WhatsApp message",
  };
  return (
    <Drawer
      title={titles[t]}
      sub={b.id + " · " + groupName(carOf(s, b))}
      onClose={close}
      wide={["handover", "return", "correct", "extend"].includes(t)}
    >
      {t === "fullExport" ? (
        <FullExport b={b} />
      ) : t === "correct" ? (
        <BookingEditor b={b} focus={modal.focus} />
      ) : t === "extend" ? (
        <Extension b={b} />
      ) : t === "handover" ? (
        <Handover b={b} />
      ) : t === "return" ? (
        <ReturnCar b={b} />
      ) : t === "message" ? (
        <Message b={b} />
      ) : (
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
              : t === "release"
                ? "Confirm release"
                : t === "cancel"
                  ? "Cancel reservation"
                  : "Save"
          }
          onSubmit={async (p, f) => {
            if (t === "payment")
              await uploads.commit(
                () =>
                  save(t, {
                    ...p,
                    bookingId: b.id,
                    lines: lines.map(({ method, amount }) => ({
                      method,
                      amount,
                    })),
                  }),
                (res) => proofJobs(lines, b.id, res.paymentIds),
              );
            else
              await save(t, {
                ...p,
                bookingId: b.id,
                items: f.getAll("items"),
              });
            close();
            notice(
              t === "release" ? "Security receipt updated" : "Booking updated",
            );
          }}
        >
          {t === "release" ? (
            <>
              <p>
                {[b.custody.bike, b.custody.location]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="checks">
                {b.custody.items
                  .filter((x) => !x.voided && !x.releasedAt)
                  .map((x) => (
                    <Tick
                      key={x.label}
                      name="items"
                      value={x.label}
                      defaultChecked
                    >
                      {x.label}
                    </Tick>
                  ))}
              </div>
              <Input
                label="Returned to"
                name="to"
                defaultValue={customerOf(s, b).name}
                required
              />
            </>
          ) : t === "cancel" ? (
            <Area name="reason" label="Cancellation reason" required />
          ) : (
            <>
              <Facts
                entries={[
                  ["Rental balance", money(q.due)],
                  ["Refundable cash held", money(q.deposit)],
                ]}
              />
              {t === "payment" ? (
                <>
                  <PaymentLines
                    label="Rental payment"
                    lines={lines}
                    onChange={setLines}
                  />
                  <small>
                    After saving, attach a screenshot to the matching payment
                    under Bill &amp; payments.
                  </small>
                </>
              ) : (
                <>
                  <Input
                    name="amount"
                    label="Amount (₹)"
                    type="number"
                    min=".01"
                    step=".01"
                    max={
                      t === "payment"
                        ? q.due
                        : t === "rentalRefund"
                          ? -q.due
                          : t === "refund"
                            ? q.deposit
                            : t === "applyDeposit"
                              ? Math.min(q.due, q.deposit)
                              : undefined
                    }
                    required
                  />
                  <Select
                    label="Payment method"
                    name="method"
                    options={METHODS}
                  />
                </>
              )}
              <Area
                label="Reason / transaction reference"
                name="note"
                required={t === "applyDeposit"}
              />
            </>
          )}
        </Form>
      )}
    </Drawer>
  );
}
