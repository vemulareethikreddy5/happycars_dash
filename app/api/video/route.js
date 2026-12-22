import {
  actor,
  bucket,
  database,
  respond,
  failure,
  sameOrigin,
  forViewer,
} from "../../../lib/access";
import { FleetError, can } from "../../../lib/commands.mjs";
import {
  boundedBytes,
  startVideo,
  uploadVideoPart,
  finishVideo,
  removeVideo,
} from "../../../lib/video-store.mjs";

export const dynamic = "force-dynamic";
export async function POST(req) {
  try {
    sameOrigin(req);
    const user = await actor(req.headers);
    if (!can(user.role, "media"))
      throw new FleetError("Your role cannot manage videos.", 403);
    const mime = req.headers.get("content-type")?.split(";")[0];
    const db = database(),
      store = bucket();
    if (mime === "application/octet-stream")
      return respond(await uploadVideoPart(db, store, user, req));
    if (mime !== "application/json")
      throw new FleetError("Unsupported upload request.", 415);
    const raw = await boundedBytes(req, 16 * 1024);
    let body;
    try {
      body = JSON.parse(new TextDecoder().decode(raw));
    } catch {
      throw new FleetError("Invalid video request.");
    }
    const method =
      body?.action === "start"
        ? startVideo
        : body?.action === "finish"
          ? finishVideo
          : body?.action === "delete"
            ? removeVideo
            : null;
    if (!method) throw new FleetError("Unknown video action.");
    const out = await method(db, store, user, body);
    return respond(out.saved ? { saved: forViewer(out.saved, user) } : out);
  } catch (e) {
    return failure(e);
  }
}
