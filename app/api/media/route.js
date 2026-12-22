import {
  actor,
  bucket,
  database,
  failure,
  respond,
  sameOrigin,
  forViewer,
} from "../../../lib/access";
import { readState } from "../../../lib/storage.mjs";
import { can, FleetError } from "../../../lib/commands.mjs";
import { MAX_FILE } from "../../../lib/media-types.mjs";
import { mediaRange, writeEvidence } from "../../../lib/evidence.mjs";
export const dynamic = "force-dynamic";
export async function POST(req) {
  try {
    sameOrigin(req);
    const user = await actor(req.headers);
    if (!can(user.role, "media") && !can(user.role, "paymentProof"))
      throw new FleetError("Your staff role cannot upload evidence.", 403);
    if (Number(req.headers.get("content-length")) > MAX_FILE + 1024 * 1024)
      throw new FleetError(
        "Use the resumable uploader for videos up to 500 MB. Photos and PDFs can be up to 35 MB.",
        413,
      );
    const form = await req.formData();
    const result = await writeEvidence(database(), bucket(), user, {
      space: String(form.get("space")),
      booking: String(form.get("booking")),
      kind: String(form.get("kind")),
      paymentId: String(form.get("paymentId") || ""),
      file: form.get("file"),
      token: form.get("token"),
    });
    return respond(forViewer(result, user));
  } catch (e) {
    return failure(e);
  }
}
export async function GET(req) {
  try {
    const user = await actor(req.headers);
    const key = new URL(req.url).searchParams.get("key") || "";
    const [space, bid] = key.split("/"),
      snap = await readState(database(), space);
    const meta = [...snap.state.bookings, ...snap.state.customers]
      .find((b) => b.id === bid)
      ?.media?.find((m) => m.id === key);
    if (
      !can(
        user.role,
        meta?.kind === "Payment screenshot" ? "paymentProof" : "media",
      )
    )
      throw new FleetError("Your staff role cannot open this attachment.", 403);
    if (!meta || meta.removing)
      throw new FleetError("Attachment unavailable.", 404);
    const range = mediaRange(req.headers.get("range"), meta.size);
    if (range === false)
      return new Response(null, {
        status: 416,
        headers: {
          "Content-Range": "bytes */" + meta.size,
          "Cache-Control": "private, no-store",
        },
      });
    const obj = await bucket().get(key, range ? { range } : undefined);
    if (!obj) throw new FleetError("File unavailable.", 404);
    return new Response(obj.body, {
      status: range ? 206 : 200,
      headers: {
        "Content-Type": meta.mime,
        "Accept-Ranges": "bytes",
        "Content-Length": String(range?.length || meta.size),
        ...(range
          ? {
              "Content-Range":
                "bytes " +
                range.offset +
                "-" +
                (range.offset + range.length - 1) +
                "/" +
                meta.size,
            }
          : {}),
        "Content-Disposition":
          "inline; filename*=UTF-8''" + encodeURIComponent(meta.name),
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  } catch (e) {
    return failure(e);
  }
}
