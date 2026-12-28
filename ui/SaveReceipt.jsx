"use client";
import { useCallback, useEffect, useState } from "react";
import {
  pendingRequest,
  isPendingInflight,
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
      if (active) {
        setRef(p?.token && !isPendingInflight(p.token) ? p.token : null);
      }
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

  const check = useCallback(
    async (discard = false) => {
      if (!ref) return;
      try {
        const out = discard
          ? await privateJSON("/api/receipts", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ space, reference: ref }),
            })
          : await privateJSON(
              "/api/receipts?" +
                new URLSearchParams({ space, reference: ref }),
            );
        if (out.status === "unconfirmed") {
          setUnconfirmed(true);
          setMessage(
            "Previous save did not reach the desk. Retry it or discard to continue.",
          );
          return;
        }
        await clearRequest(scope, ref);
        await sync();
        if (out.status === "confirmed") {
          if (typeof out.id === "string" && /^HC\d+$/.test(out.id))
            go("booking/" + out.id);
          notice("Confirmed by the desk" + (out.id ? " · " + out.id : ""));
        } else {
          notice("Unsaved request discarded");
        }
      } catch (e) {
        setMessage(e.message);
      }
    },
    [ref, scope, space, go, sync, notice],
  );

  useEffect(() => {
    setMessage("");
    setUnconfirmed(false);
    if (ref) void check(false);
  }, [ref, check]);

  if (!ref) return null;
  return (
    <aside className="notice warn receipt-notice" aria-label="Last save">
      <span>{message || "Checking last save…"}</span>
      <button type="button" onClick={() => check(false)}>
        Check receipt
      </button>
      {unconfirmed && (
        <button type="button" onClick={() => check(true)}>
          Discard unsaved request
        </button>
      )}
    </aside>
  );
}
