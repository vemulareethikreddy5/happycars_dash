import { env } from "cloudflare:workers";
import { actor, database, respond, failure } from "../../../lib/access";
import { readState } from "../../../lib/storage.mjs";
import { FleetError } from "../../../lib/commands.mjs";
export const dynamic = "force-dynamic";
export async function GET(req) {
  try {
    const user = await actor(req.headers);
    if (user.role === "Accounts")
      throw new FleetError("Tracking is restricted to fleet operations.", 403);
    const q = new URL(req.url).searchParams,
      space = q.get("space") ?? "live",
      snap = await readState(database(), space);
    const car = snap.state.cars.find((c) => c.id === q.get("car"));
    if (!car) throw new FleetError("Vehicle unavailable.", 404);
    if (!env.CARGET_FEED_URL || !car.gpsId)
      return respond({
        connected: false,
        link: car.gpsLink || "",
        reason: !env.CARGET_FEED_URL
          ? "The read-only fleet feed has not been connected."
          : "Add the tracker device ID to this vehicle.",
      });
    const url = new URL(env.CARGET_FEED_URL);
    if (url.protocol !== "https:")
      throw new FleetError("The tracking feed must use HTTPS.", 503);
    const response = await fetch(url.toString(), {
      headers: env.CARGET_TOKEN
        ? { Authorization: "Bearer " + env.CARGET_TOKEN }
        : {},
      signal: AbortSignal.timeout(6000),
      redirect: "error",
    });
    if (!response.ok)
      throw new FleetError("The tracking provider is unavailable.", 503);
    const feed = await response.json(),
      r = (Array.isArray(feed) ? feed : feed.vehicles || []).find(
        (v) => String(v.deviceId) === car.gpsId,
      );
    if (
      !r ||
      !r.updatedAt ||
      !Number.isFinite(Date.parse(r.updatedAt)) ||
      !Number.isFinite(Number(r.lat)) ||
      !Number.isFinite(Number(r.lng)) ||
      Math.abs(Number(r.lat)) > 90 ||
      Math.abs(Number(r.lng)) > 180
    )
      return respond({ connected: true, fix: null, link: car.gpsLink });
    return respond({
      connected: true,
      fix: {
        lat: Number(r.lat),
        lng: Number(r.lng),
        at: new Date(r.updatedAt).toISOString(),
        stale: Date.now() - Date.parse(r.updatedAt) > 15 * 60000,
      },
      link: car.gpsLink,
    });
  } catch (e) {
    return failure(e);
  }
}
