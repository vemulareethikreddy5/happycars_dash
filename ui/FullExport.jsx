"use client";
import { useState } from "react";
import { FileText, Download, Share2 } from "lucide-react";
import { useDesk, Btn, Facts } from "./core";
import { privateJSON } from "../lib/client-requests.mjs";
import { bookingReport } from "../lib/booking-report.mjs";
import { find, customerOf } from "../lib/fleet.mjs";
import { relatedEdits } from "../lib/corrections.mjs";
export function FullExport({ b }) {
  const { s, space, accept, close } = useDesk();
  const customer = customerOf(s, b);
  const [pdf, setPdf] = useState(null),
    [progress, setProgress] = useState(""),
    [error, setError] = useState("");
  const files = [...(customer.media || []), ...b.media].filter(
    (m) => !m.removing,
  );
  const fingerprint = (state, booking) =>
    JSON.stringify([
      booking,
      customerOf(state, booking),
      relatedEdits(state, booking),
    ]);
  const stale = pdf && pdf.version !== fingerprint(s, b);
  async function generate() {
    setError("");
    setPdf(null);
    setProgress("Checking saved records…");
    try {
      const snap = await privateJSON("/api/workspace?space=" + space);
      if (!["Owner", "Booking desk"].includes(snap.user.role))
        throw Error("Your role cannot export the full record.");
      accept(snap);
      const booking = find(snap.state.bookings, b.id);
      if (!booking) throw Error("Booking unavailable.");
      const { renderBookingPDF } = await import("../lib/full-pdf.mjs");
      const data = bookingReport(snap.state, booking, space);
      const result = await renderBookingPDF(data, setProgress);
      const file = new File(
        [result.bytes],
        "Happy-Cars-" + space + "-" + b.id + "-full.pdf",
        { type: "application/pdf" },
      );
      setPdf({
        file,
        pages: result.pages,
        only: result.attachmentOnly,
        version: fingerprint(snap.state, booking),
      });
    } catch (e) {
      setError(e.message || "Could not create the PDF. Please retry.");
    } finally {
      setProgress("");
    }
  }
  function download() {
    const url = URL.createObjectURL(pdf.file),
      link = document.createElement("a");
    link.href = url;
    link.download = pdf.file.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  async function share() {
    try {
      await navigator.share({
        files: [pdf.file],
        title: "Happy Cars · " + b.id,
      });
    } catch (e) {
      if (e.name !== "AbortError")
        setError(
          "Sharing was unavailable. Download the PDF to share it from Files.",
        );
    }
  }
  return (
    <div className="drawer-form">
      <div className="form-content">
        <div className="notice warn">
          <b>Private staff record</b>
          <p>
            This includes customer documents, personal phone numbers, payment
            proofs and edit history. Share it only with authorised recipients.
          </p>
        </div>
        <Facts
          entries={[
            ["Booking", b.id + " · " + b.status],
            ["Customer", customer.name],
            [
              "Trip",
              b.returned
                ? "Final invoice included"
                : "Current quote · return pending",
            ],
            [
              "Original files",
              files.length +
                " · " +
                (files.reduce((n, f) => n + f.size, 0) / 1048576).toFixed(2) +
                " MB",
            ],
            ["Edit records", relatedEdits(s, b).length],
          ]}
        />
        <p>
          Includes the customer profile, trip details, agreement, inspections,
          security, payments, discounts and all saved uploads, including
          superseded files.
        </p>
        <p>
          Photos and readable PDFs appear as pages. To open videos or protected
          files, use the Attachments panel of a desktop PDF reader.
        </p>
        {progress && <p role="status">{progress}</p>}
        {pdf && !stale && (
          <div className="notice" role="status">
            <b>
              PDF ready · {pdf.pages} pages ·{" "}
              {(pdf.file.size / 1048576).toFixed(2)} MB
            </b>
            {!!pdf.only && (
              <p>{pdf.only} original file(s) included as attachments only.</p>
            )}
          </div>
        )}
        {stale && (
          <p role="alert">
            The booking changed. Prepare the updated PDF before sharing.
          </p>
        )}
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <footer>
        <div className="actions">
          <Btn onClick={close}>Close</Btn>
          {!pdf || stale ? (
            <Btn
              kind="primary"
              icon={FileText}
              disabled={!!progress}
              onClick={generate}
            >
              {progress ? "Preparing…" : "Prepare full PDF"}
            </Btn>
          ) : (
            <>
              <Btn icon={Download} kind="primary" onClick={download}>
                Download PDF
              </Btn>
              {navigator.canShare?.({ files: [pdf.file] }) && (
                <Btn icon={Share2} onClick={share}>
                  Share PDF
                </Btn>
              )}
            </>
          )}
        </div>
      </footer>
    </div>
  );
}
