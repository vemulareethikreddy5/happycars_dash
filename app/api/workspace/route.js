import {
  actor,
  database,
  failure,
  respond,
  sameOrigin,
  forViewer,
} from "../../../lib/access";
import { readState, commitCommand } from "../../../lib/storage.mjs";
import { FleetError } from "../../../lib/commands.mjs";
export const dynamic = "force-dynamic";
export async function GET(req) {
  try {
    const user = await actor(req.headers),
      q = new URL(req.url).searchParams;
    return respond(
      forViewer(await readState(database(), q.get("space") ?? "live"), user),
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req) {
  try {
    sameOrigin(req);
    const user = await actor(req.headers),
      { space, op, payload, token } = await req.json();
    if (
      ["media", "paymentProof", "beginVideoRemoval", "deleteVideo"].includes(op)
    )
      throw new FleetError("Use the attachment uploader.");
    return respond(
      forViewer(
        await commitCommand(database(), space, op, payload || {}, user, token),
        user,
      ),
    );
  } catch (e) {
    return failure(e);
  }
}
