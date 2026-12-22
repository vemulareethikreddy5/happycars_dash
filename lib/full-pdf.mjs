import { isVideo, VIDEO_PART } from "./media-types.mjs";
import { PDFDocument, StandardFonts, rgb, PageSizes, PDFName } from "pdf-lib";

const [W, H] = PageSizes.A4,
  L = 33,
  inner = W - 2 * L;
const black = rgb(0.09, 0.12, 0.17),
  muted = rgb(0.3, 0.34, 0.4),
  yellow = rgb(248 / 255, 201 / 255, 7 / 255),
  line = rgb(0.87, 0.89, 0.92),
  paper = rgb(0.95, 0.96, 0.97);
function splitLines(text, width, measure) {
  const lines = [];
  for (const p of String(text).replace(/\t/g, "  ").split(/\r?\n/)) {
    let current = "";
    for (const word of p.split(/\s+/)) {
      if (measure(current + (current ? " " : "") + word) > width && current) {
        lines.push(current);
        current = "";
      }
      if (measure(word) <= width) {
        current += (current ? " " : "") + word;
        continue;
      }
      for (const char of word) {
        if (measure(current + char) > width) {
          lines.push(current);
          current = "";
        }
        current += char;
      }
    }
    lines.push(current);
  }
  return lines;
}
async function imagePreview(doc, bytes, mime) {
  if (typeof document === "undefined")
    return mime === "image/png" ? doc.embedPng(bytes) : doc.embedJpg(bytes);
  const src = URL.createObjectURL(new Blob([bytes], { type: mime }));
  try {
    const image = new Image();
    image.src = src;
    await image.decode();
    const scale = Math.min(
      1,
      2000 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.93),
    );
    canvas.width = canvas.height = 0;
    return doc.embedJpg(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(src);
  }
}
async function readOriginal(m) {
  const r = await fetch("/api/media?key=" + encodeURIComponent(m.id), {
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
  });
  if (!r.ok || r.headers.get("content-type")?.split(";")[0] !== m.mime)
    throw Error("Missing attachment");
  if (isVideo(m.mime) && m.size > VIDEO_PART) return r.blob();
  return new Uint8Array(await r.arrayBuffer());
}

export async function renderBookingPDF(
  data,
  progress = () => {},
  read = readOriginal,
) {
  const pdf = await PDFDocument.create();
  const regular = await pdf.embedFont(StandardFonts.Helvetica),
    bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  pdf.setTitle("Happy Cars Hyderabad · " + data.id + " · Full booking record");
  pdf.setAuthor("Happy Cars Hyderabad");
  let page,
    y,
    num = 0;
  const canvas =
    typeof document !== "undefined" ? document.createElement("canvas") : null;
  const ctx = canvas?.getContext("2d");
  function font(size, weight) {
    return (weight ? "bold " : "") + size * 3 + "px Arial, sans-serif";
  }
  function clean(text) {
    return String(text)
      .replace(/[\u202f\u00a0]/g, " ")
      .replace(/₹/g, "INR ")
      .replace(/[\x00-\x08\x0b-\x1f]/g, "");
  }
  function width(v, size = 10, strong = false) {
    const str = clean(v);
    try {
      return (strong ? bold : regular).widthOfTextAtSize(str, size);
    } catch {
      if (ctx) {
        ctx.font = font(size, strong);
        return ctx.measureText(str).width / 3;
      }
      return str.length * size;
    }
  }
  async function write(text, x, top, size = 10, strong = false, color = black) {
    const value = clean(text),
      face = strong ? bold : regular;
    if (!value) return;
    try {
      face.encodeText(value);
    } catch (e) {
      // Shape Telugu and other scripts with the device's native text renderer.
      if (!ctx) throw e;
      canvas.width = Math.ceil(width(value, size, strong) * 3) + 10;
      canvas.height = Math.ceil(size * 5.4);
      ctx.font = font(size, strong);
      ctx.fillStyle = "#172033";
      ctx.fillText(value, 1, size * 3.5);
      const img = await pdf.embedPng(canvas.toDataURL("image/png"));
      page.drawImage(img, {
        x,
        y: H - top - size * 0.75,
        width: canvas.width / 3,
        height: canvas.height / 3,
      });
      return;
    }
    page.drawText(value, { x, y: H - top, font: face, size, color });
  }
  function box(x, top, w, h, color) {
    page.drawRectangle({ x, y: H - top - h, width: w, height: h, color });
  }
  async function nextPage() {
    page = pdf.addPage(PageSizes.A4);
    num++;
    box(0, 0, W, 7, yellow);
    box(L, 23, 29, 23, yellow);
    await write("HC", L + 6, 39, 11, true);
    await write("Happy Cars Hyderabad", L + 38, 39, 14, true);
    await write(
      data.id +
        "   /   " +
        data.space.toUpperCase() +
        "   /   " +
        data.status.toUpperCase(),
      W - L - 186,
      39,
      9,
      true,
    );
    box(L, H - 39, inner, 0.7, line);
    await write(
      "PRIVATE   /   " + data.id + "     ·     " + data.created + " IST",
      L,
      H - 22,
      8,
      true,
      muted,
    );
    await write("Record " + num, W - L - 58, H - 22, 8, true, muted);
    y = 62;
  }
  await nextPage();
  await write("Booking record", L, 85, 24, true);
  await write(
    "All times in IST   /   " + data.files.length + " original file(s)",
    L,
    103,
    10,
    false,
    muted,
  );
  box(L, 117, inner, 53, paper);
  for (const [i, [k, v]] of data.summary.entries()) {
    const x = L + 10 + (i * inner) / 4;
    await write(k, x, 136, 9, false, muted);
    await write(
      v,
      x,
      155,
      Math.min(12, 110 / Math.max(1, width(v, 1, true))),
      true,
    );
  }
  y = 185;
  for (const { title, rows } of data.sections) {
    if (y > H - 103) await nextPage();
    box(L, y, 3, 17, yellow);
    await write(title, L + 10, y + 13, 12, true);
    y += 24;
    for (const [k, v] of rows) {
      const left = splitLines(k, 147, (t) => width(t, 9, true)),
        right = splitLines(v, inner - 170, (t) => width(t, 10));
      const n = Math.max(left.length, right.length);
      if (y + 14 * n + 10 > H - 48 && n < 42) await nextPage();
      for (let j = 0; j < n; j++) {
        if (y + 18 > H - 46) await nextPage();
        await write(left[j] || "", L + 4, y + 12, 9, true, muted);
        await write(right[j] || "", L + 164, y + 12);
        y += 14;
      }
      box(L, y + 5, inner, 0.45, line);
      y += 10;
    }
    y += 12;
  }
  const largeVideos = new Map();
  let attachmentOnly = 0;
  for (const [i, m] of data.files.entries()) {
    progress(
      "Including file " + (i + 1) + " of " + data.files.length + " · " + m.name,
    );
    let bytes;
    try {
      bytes = await read(m);
      if ((bytes.size ?? bytes.byteLength) !== m.size)
        throw Error("Short read");
    } catch {
      throw Error(
        "Could not read " +
          m.name +
          ". Reconnect and retry. No partial PDF was created.",
      );
    }
    const index = String(i + 1).padStart(2, "0");
    const filename = index + "-" + m.name.replace(/[/\\\x00-\x1f]/g, "_");
    // Use a small file specification in the first revision. Don't deflate an
    // already compressed large video into a second in-memory byte array.
    const large = isVideo(m.mime) && m.size > VIDEO_PART;
    if (large)
      largeVideos.set(filename, {
        file: bytes instanceof Blob ? bytes : new Blob([bytes]),
        mime: m.mime,
      });
    await pdf.attach(large ? new Uint8Array([0]) : bytes, filename, {
      mimeType: m.mime,
      description: m.kind + " · " + m.name,
      modificationDate: new Date(m.at),
    });
    if (m.mime === "application/pdf") {
      let pages;
      try {
        const src = await PDFDocument.load(bytes, { updateMetadata: false });
        pages = await pdf.copyPages(src, src.getPageIndices());
      } catch {
        pages = [];
      }
      if (!pages.length) {
        attachmentOnly++;
        continue;
      }
      // Original files keep signatures. Preview pages don't carry active actions.
      for (const item of pages) {
        for (const key of ["AA", "Annots", "PresSteps"])
          item.node.delete(PDFName.of(key));
        pdf.addPage(item);
      }
    } else if (m.mime.startsWith("image/")) {
      let image;
      try {
        image = await imagePreview(pdf, bytes, m.mime);
      } catch {
        attachmentOnly++;
        continue;
      }
      await nextPage();
      await write(
        index + "   /   " + m.kind + (m.archived ? "   /   Superseded" : ""),
        L,
        y + 12,
        13,
        true,
      );
      y += 21;
      for (const line of splitLines(filename, inner, (t) => width(t, 9))) {
        await write(line, L, y + 10, 9, false, muted);
        y += 13;
      }
      const size = image.scaleToFit(inner, H - 60 - y);
      page.drawImage(image, {
        x: (W - size.width) / 2,
        y: 50 + (H - 60 - y - size.height) / 2,
        ...size,
      });
    } else attachmentOnly++;
  }
  progress("Preparing PDF…");
  const base = await pdf.save({
    objectsPerTick: 32,
    useObjectStreams: !largeVideos.size,
  });
  const bytes = largeVideos.size
    ? attachVideoBlobs(pdf, base, largeVideos)
    : base;
  return { bytes, pages: pdf.getPageCount(), attachmentOnly };
}

// Append one standard PDF incremental revision. The main PDF, original video
// blobs and trailer remain separate Blob parts, including when wrapped in File.
function attachVideoBlobs(pdf, base, largeVideos) {
  const name = PDFName.of;
  const files = pdf.catalog
    .lookup(name("Names"))
    .lookup(name("EmbeddedFiles"))
    .lookup(name("Names"));
  const previous = Number(
    /startxref\s+(\d+)\s+%%EOF\s*$/.exec(
      new TextDecoder().decode(base.slice(-256)),
    )?.[1],
  );
  if (!Number.isSafeInteger(previous))
    throw Error("Could not prepare video attachments.");
  const pieces = [base],
    refs = [];
  let size = base.byteLength;
  function ascii(text) {
    const bytes = new TextEncoder().encode(text);
    pieces.push(bytes);
    size += bytes.length;
  }
  ascii("\n");
  for (let i = 0; i < files.size(); i += 2) {
    const video = largeVideos.get(files.lookup(i).decodeText());
    if (!video) continue;
    const ref = files
      .lookup(i + 1)
      .lookup(name("EF"))
      .get(name("F"));
    const { file, mime } = video;
    refs.push({ ref, offset: size });
    ascii(
      ref.objectNumber +
        " " +
        ref.generationNumber +
        " obj\n<< /Type /EmbeddedFile /Subtype " +
        name(mime).toString() +
        " /Length " +
        file.size +
        " /Params << /Size " +
        file.size +
        " >> >>\nstream\n",
    );
    pieces.push(file);
    size += file.size;
    ascii("\nendstream\nendobj\n");
  }
  if (refs.length !== largeVideos.size)
    throw Error("A video could not be added. Retry the full PDF.");
  const offset = size;
  ascii("xref\n");
  for (const { ref, offset } of refs.sort(
    (a, b) => a.ref.objectNumber - b.ref.objectNumber,
  )) {
    ascii(
      ref.objectNumber +
        " 1\n" +
        String(offset).padStart(10, "0") +
        " " +
        String(ref.generationNumber).padStart(5, "0") +
        " n \n",
    );
  }
  const { Root, Info } = pdf.context.trailerInfo;
  ascii(
    "trailer\n<< /Size " +
      (pdf.context.largestObjectNumber + 1) +
      " /Root " +
      Root +
      " /Info " +
      Info +
      " /Prev " +
      previous +
      " >>\nstartxref\n" +
      offset +
      "\n%%EOF\n",
  );
  return new Blob(pieces, { type: "application/pdf" });
}
