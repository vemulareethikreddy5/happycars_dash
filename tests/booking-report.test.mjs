import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PDFDocument, PDFName, decodePDFRawStream } from "pdf-lib";
import { bookingReport } from "../lib/booking-report.mjs";
import { renderBookingPDF } from "../lib/full-pdf.mjs";
import { completedTrip } from "./support.mjs";
import { customerOf } from "../lib/fleet.mjs";

test("full booking PDF before and after return embeds each original, including PDFs and video", async () => {
  const s = completedTrip();
  const b = s.bookings.find((x) => x.id === "HC0001");
  const c = customerOf(s, b);
  const originals = new Map([
    ["id.pdf", readFileSync("public/assets/rental-agreement.pdf")],
    ["advance.jpg", readFileSync("public/assets/innova.jpg")],
    [
      "walkaround.mp4",
      Buffer.from("Synthetic fixture for a binary attachment"),
    ],
  ]);
  function attachment(name, mime, kind) {
    return {
      id: "test/" + name,
      name,
      mime,
      kind,
      size: originals.get(name).length,
      at: b.created,
      by: "QA",
    };
  }
  c.media = [attachment("id.pdf", "application/pdf", "Customer document")];
  b.media = [
    {
      ...attachment("advance.jpg", "image/jpeg", "Payment screenshot"),
      paymentId: b.payments[0].id,
    },
    attachment("walkaround.mp4", "video/mp4", "Pickup evidence"),
  ];
  b.handover.reference1 = "0000000001";
  b.handover.reference2 = "0000000002";
  b.customGear = "Cooler with case";
  b.discountReason = "QA price";
  const completed = bookingReport(s, b, "live");
  assert.deepEqual(
    completed.summary.map((x) => x[1]),
    ["INR 5,539", "INR 1,000", "INR 4,539", "INR 0"],
  );
  const all = JSON.stringify(completed.sections);
  for (const x of [
    "Cooler with case",
    "QA price",
    "0000000001",
    "0000000002",
    "365 km",
    "INR 1,040",
    b.handover.agreement,
    b.payments[0].id,
  ])
    assert.ok(all.includes(x), x);
  b.status = "Ongoing";
  b.returned = null;
  const ongoing = bookingReport(s, b, "live");
  assert.equal(
    ongoing.sections.find((x) => x.title === "Return inspection").rows[0][1],
    "Pending",
  );
  for (const data of [ongoing, completed]) {
    const { bytes, pages, attachmentOnly } = await renderBookingPDF(
      data,
      undefined,
      (m) => new Uint8Array(originals.get(m.name)),
    );
    const doc = await PDFDocument.load(bytes);
    assert.equal(attachmentOnly, 1);
    assert.equal(doc.getPageCount(), pages);
    assert.ok(pages >= 5);
    const lookup = (obj, key) => obj.lookup(PDFName.of(key));
    const names = lookup(
      lookup(lookup(doc.catalog, "Names"), "EmbeddedFiles"),
      "Names",
    );
    assert.equal(names.size(), 6);
    for (let i = 0; i < 3; i++) {
      const entry = names.lookup(2 * i + 1),
        stream = lookup(lookup(entry, "EF"), "F");
      const name = lookup(entry, "UF").decodeText().slice(3);
      assert.deepEqual(
        Buffer.from(decodePDFRawStream(stream).decode()),
        originals.get(name),
      );
    }
  }
  await assert.rejects(
    renderBookingPDF(ongoing, undefined, () => new Uint8Array(0)),
    /No partial PDF/,
  );
});

test("large videos export as original blob streams and a deleted video is left out", async () => {
  const s = completedTrip(),
    b = s.bookings[0],
    c = customerOf(s, b);
  const video = new Blob([
    "test header",
    new Uint8Array(9 * 1024 * 1024),
    "test trailer",
  ]);
  const file = {
    name: "walkaround.mp4",
    id: "v1",
    kind: "Pickup evidence",
    mime: "video/mp4",
    size: video.size,
    at: b.created,
    by: "QA",
  };
  b.media = [file, { ...file, id: "v2", kind: "Return evidence" }];
  c.media = [{ ...file, id: "v3", kind: "Customer document", removing: true }];
  const data = bookingReport(s, b, "live");
  assert.equal(data.files.length, 2);
  const result = await renderBookingPDF(data, undefined, () => video);
  assert.ok(result.bytes instanceof Blob);
  const pdf = await PDFDocument.load(await result.bytes.arrayBuffer());
  const n = PDFName.of;
  const names = pdf.catalog
    .lookup(n("Names"))
    .lookup(n("EmbeddedFiles"))
    .lookup(n("Names"));
  assert.equal(names.size(), 4);
  for (const index of [1, 3]) {
    const stream = names.lookup(index).lookup(n("EF")).lookup(n("F"));
    assert.deepEqual(
      Buffer.from(stream.getContents()),
      Buffer.from(await video.arrayBuffer()),
    );
  }
});
