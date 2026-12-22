import { jsPDF } from "jspdf";
export function invoicePDF(doc) {
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  pdf.setProperties({
    title: "Happy Cars invoice " + doc.id,
    author: "Happy Cars Hyderabad",
  });
  const canvas = document.createElement("canvas");
  canvas.width = 1240;
  canvas.height = 1754;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw Error("PDF is unavailable on this device.");
  const sheet = () => {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 1240, 1754);
    ctx.fillStyle = "#191a17";
  };
  function text(
    value,
    x,
    y,
    weight = 400,
    size = 30,
    max = 1060,
    align = "left",
  ) {
    ctx.font = weight + " " + size + "px system-ui, sans-serif";
    ctx.textAlign = align;
    ctx.fillStyle = "#191a17";
    ctx.fillText(String(value), x, y, max);
  }
  const flush = () =>
    pdf.addImage(canvas.toDataURL("image/jpeg", 0.96), "JPEG", 0, 0, 210, 297);
  sheet();
  ctx.fillStyle = "#f8c907";
  ctx.fillRect(0, 0, 1240, 24);
  text("Happy Cars Hyderabad", 84, 135, 750, 53);
  text("Madhapur · Self-drive rentals", 84, 191);
  text(
    "Rental invoice · " + doc.id,
    84,
    302,
    690,
    42,
  );
  let y = 377;
  function row(label, value, bold = false) {
    if (y > 1570) {
      flush();
      pdf.addPage();
      sheet();
      y = 120;
    }
    text(label, 84, y, bold ? 700 : 450, 29, 680);
    text(value, 1154, y, bold ? 750 : 600, 29, 440, "right");
    ctx.fillStyle = "#e5e7ea";
    ctx.fillRect(84, y + 21, 1072, 1.5);
    y += 66;
  }
  for (const [k, v] of doc.meta) row(k, v);
  y += 30;
  for (const [k, v] of doc.lines)
    row(
      k,
      v,
      k === "Invoice total" || k === "Balance due" || k === "Rental credit",
    );
  y += 20;
  row("Refundable cash security held separately", doc.security);
  flush();
  return new File(
    [pdf.output("blob")],
    "Happy-Cars-" + doc.id + "-invoice.pdf",
    { type: "application/pdf" },
  );
}
