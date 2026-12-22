"use client";
import { useEffect, useState } from "react";
import {
  pendingRequest,
  clearRequest,
  privateJSON,
} from "../lib/client-requests.mjs";
export function SaveReceipt({ scope, space, go, sync, notice }) {
  const [ref, setRef] = useState(null),
    [message, setMessage] = useState(""),
    [unconfirmed, setUnconfirmed] = useState(false);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      const p = await pendingRequest(scope);
      if (active) setRef(p?.token || null);
    };
    refresh();
    window.addEventListener("hc-pending-changed", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      active = false;
      window.removeEventListener("hc-pending-changed", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [scope]);
  useEffect(() => {
    setMessage("");
    setUnconfirmed(false);
  }, [ref]);
  if (!ref) return null;
  async function check(discard = false) {
    try {
      const out = discard
        ? await privateJSON("/api/receipts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ space, reference: ref }),
          })
        : await privateJSON(
            "/api/receipts?" + new URLSearchParams({ space, reference: ref }),
          );
      if (out.status === "unconfirmed") {
        setUnconfirmed(true);
        setMessage(
          "No receipt yet. Retry with the original values, or discard this unsaved request.",
        );
        return;
      }
      await clearRequest(scope, ref);
      await sync();
      if (out.status === "confirmed") {
        if (typeof out.id === "string" && /^HC\d+$/.test(out.id))
          go("booking/" + out.id);
        else go("dashboard");
        notice("Confirmed by the desk" + (out.id ? " · " + out.id : ""));
      } else notice("Unsaved request discarded");
    } catch (e) {
      setMessage(e.message);
    }
  }
  return (
    <aside className="notice warn receipt-notice" aria-label="Last save">
      <span>{message || "Last save awaiting confirmation."}</span>
      <button type="button" onClick={() => check()}>
        Check receipt
      </button>
      {unconfirmed && (
        <button type="button" onClick={() => check(true)}>
          Discard if unsaved
        </button>
      )}
    </aside>
  );
}
