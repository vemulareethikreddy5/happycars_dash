export const SITE_ORIGIN =
  "https://happy-cars-hyderabad-fleet.archedcrab.chatgpt.site";
export const APP_ID = "in.happycars.hyderabad.fleet";
export const MOBILE_VERSION = "1.2.0";
export const NONCE = /^[a-f0-9]{32}$/;
const tasks = new Map([
  ["dashboard", "dashboard"],
  ["bookings", "bookings"],
  ["handover", "bookings?set=todayBookings"],
  ["returns", "bookings?set=todayReturns"],
  ["new", "new-booking"],
  ["availability", "availability"],
  ["cars", "cars"],
  ["others", "others"],
]);
export function workspacePath(task, space) {
  const destination = space == null || space === "live" ? tasks.get(task) : null;
  return "/?space=live#" + (destination || "dashboard");
}
export function startAddress(state) {
  if (!NONCE.test(state)) throw Error("Invalid app return reference.");
  return SITE_ORIGIN + "/mobile/connect?state=" + state;
}
export function callbackAddress(state) {
  if (!NONCE.test(state)) throw Error("Invalid app return reference.");
  return APP_ID + "://session/return?state=" + state;
}
export function acceptCallback(raw, pending, now = Date.now()) {
  if (
    !pending ||
    !NONCE.test(pending.state) ||
    !Number.isFinite(pending.at) ||
    now < pending.at ||
    now - pending.at > 10 * 60 * 1000
  )
    return false;
  try {
    return new URL(raw).href === callbackAddress(pending.state);
  } catch {
    return false;
  }
}
