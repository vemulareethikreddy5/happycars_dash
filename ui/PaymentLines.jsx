"use client";
import { FilePicker } from "./Files";
import { Input, Select } from "./core";
import { METHODS, money } from "../lib/fleet.mjs";
export default function PaymentLines({
  label,
  lines,
  onChange,
  allowZero = false,
}) {
  function update(i, key, value) {
    onChange(
      lines.map((line, j) => (i === j ? { ...line, [key]: value } : line)),
    );
  }
  return (
    <fieldset className="split-payments">
      <legend>{label}</legend>
      {lines.map((line, i) => (
        <div key={i} className="form-grid">
          <Select
            label={"Method " + (i + 1)}
            value={line.method}
            options={METHODS}
            onChange={(e) => update(i, "method", e.target.value)}
          />
          <Input
            label={"Amount " + (i + 1) + " (₹)"}
            type="number"
            step=".01"
            min={allowZero ? 0 : ".01"}
            required={!allowZero}
            placeholder="0"
            value={line.amount}
            onChange={(e) => update(i, "amount", e.target.value)}
          />
          <FilePicker
            label={
              (allowZero ? "Advance " : "Payment ") +
              (i + 1) +
              " proof (optional)"
            }
            files={line.files}
            photos
            onChange={(files) => update(i, "files", files)}
          />
          {lines.length > 1 && (
            <button
              type="button"
              className="text-btn"
              onClick={() => onChange(lines.filter((_, j) => i !== j))}
            >
              Remove method {i + 1}
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        className="text-btn"
        onClick={() =>
          onChange([
            ...lines,
            {
              method:
                METHODS.find((m) => !lines.some((l) => l.method === m)) ||
                "UPI",
              amount: "",
            },
          ])
        }
      >
        ＋ Add payment method
      </button>
      <strong>
        Total {money(lines.reduce((n, l) => n + Number(l.amount || 0), 0))}
      </strong>
    </fieldset>
  );
}
