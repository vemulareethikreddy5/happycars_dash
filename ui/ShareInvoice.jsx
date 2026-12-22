"use client";
import { useEffect, useState } from "react";
import { Share2 } from "lucide-react";
import { Btn, useDesk } from "./core";
import { carOf, customerOf } from "../lib/fleet.mjs";
import { invoiceData, invoiceText } from "../lib/invoice-share.mjs";
export function ShareInvoice({ booking }) {
  const { s, space, notice } = useDesk(),
    [make, setMake] = useState(null);
  useEffect(() => {
    let live = true;
    import("./invoice-pdf")
      .then((module) => {
        if (live) setMake(() => module.invoicePDF);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  async function share() {
    const doc = invoiceData(
      booking,
      carOf(s, booking),
      customerOf(s, booking),
      space,
    );
    try {
      const file = make?.(doc);
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "Happy Cars invoice " + booking.id,
        });
        return;
      }
      if (navigator.share) {
        await navigator.share({
          title: "Happy Cars invoice " + booking.id,
          text: invoiceText(doc),
        });
        return;
      }
      if (file) {
        const url = URL.createObjectURL(file),
          a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        return;
      }
      await navigator.clipboard.writeText(invoiceText(doc));
      notice("Itemised invoice copied");
    } catch (e) {
      if (e.name !== "AbortError")
        notice("Use Print invoice to save a PDF on this device.");
    }
  }
  return (
    <Btn icon={Share2} onClick={share}>
      Share invoice
    </Btn>
  );
}
