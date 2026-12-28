// Pure fetch client for the local/remote MongoDB Atlas bridge.
// Safe to import inside Cloudflare Workers / vinext / workerd (no Node `mongodb` import).
import { FleetError } from "./commands.mjs";

export function createMongoBridgeHandle(bridgeUrl) {
  if (!bridgeUrl) {
    throw new FleetError("MONGO_BRIDGE_URL is not configured.", 503);
  }
  return {
    isMongo: true,
    bridgeUrl: bridgeUrl.replace(/\/+$/, ""),
  };
}

async function rpc(handle, fn, args = []) {
  if (typeof handle.rpc === "function") {
    return handle.rpc(fn, args);
  }
  let res;
  try {
    res = await fetch(`${handle.bridgeUrl}/rpc`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fn, args }),
    });
  } catch (err) {
    throw new FleetError(
      `Could not reach MongoDB bridge at ${handle.bridgeUrl}. Start it with: node scripts/mongo-bridge.mjs`,
      503,
    );
  }
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload.ok) {
    if (payload.isFleetError) {
      throw new FleetError(payload.error || "Database error.", payload.status || res.status);
    }
    throw new Error(payload.error || `MongoDB bridge failed (${res.status})`);
  }
  return payload.data;
}

export const mongoReadState = (handle, space) =>
  rpc(handle, "readState", [space]);
export const mongoCommitCommand = (handle, space, op, payload, user, commandKey) =>
  rpc(handle, "commitCommand", [space, op, payload, user, commandKey]);
export const mongoLookupReceipt = (handle, space, commandKey) =>
  rpc(handle, "lookupReceipt", [space, commandKey]);
export const mongoDiscardIfUnconfirmed = (handle, space, commandKey) =>
  rpc(handle, "discardIfUnconfirmed", [space, commandKey]);
export const mongoClaimOwnerIfEmpty = (handle, email, uid, name) =>
  rpc(handle, "claimOwnerIfEmpty", [email, uid, name]);
export const mongoFindStaffForActor = (handle, uid, email) =>
  rpc(handle, "findStaffForActor", [uid, email]);
export const mongoBindStaffUserId = (handle, email, uid) =>
  rpc(handle, "bindStaffUserId", [email, uid]);
export const mongoListStaff = (handle) => rpc(handle, "listStaff", []);
export const mongoGetStaffRole = (handle, email) =>
  rpc(handle, "getStaffRole", [email]);
export const mongoDeleteStaff = (handle, email) =>
  rpc(handle, "deleteStaff", [email]);
export const mongoUpsertStaff = (handle, email, name, role) =>
  rpc(handle, "upsertStaff", [email, name, role]);
export const mongoGetVideoSession = (handle, space, ref) =>
  rpc(handle, "getVideoSession", [space, ref]);
export const mongoDeleteVideoSession = (handle, space, ref, uploadId) =>
  rpc(handle, "deleteVideoSession", [space, ref, uploadId]);
export const mongoInsertVideoSession = (handle, space, ref, uploadId, manifest, started) =>
  rpc(handle, "insertVideoSession", [space, ref, uploadId, manifest, started]);
export const mongoDeleteExpiredVideoSessions = (handle, cutoff) =>
  rpc(handle, "deleteExpiredVideoSessions", [cutoff]);
export const mongoUpdateVideoPart = (handle, space, ref, uploadId, partNumber, partData) =>
  rpc(handle, "updateVideoPart", [space, ref, uploadId, partNumber, partData]);
