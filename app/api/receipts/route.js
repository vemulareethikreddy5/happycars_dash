import {
  actor,
  database,
  respond,
  failure,
  sameOrigin,
} from "../../../lib/access";
import { lookupReceipt, discardIfUnconfirmed } from "../../../lib/receipts.mjs";
export const dynamic = "force-dynamic";
export async function GET(req) {
  try {
    const user = await actor(req.headers),
      q = new URL(req.url).searchParams;
    return respond(
      await lookupReceipt(database(), q.get("space"), user, q.get("reference")),
    );
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req) {
  try {
    sameOrigin(req);
    const user = await actor(req.headers),
      { space, reference } = await req.json();
    return respond(
      await discardIfUnconfirmed(database(), space, user, reference),
    );
  } catch (e) {
    return failure(e);
  }
}
