import { FleetError } from "./commands.mjs";
import { mongoLookupReceipt, mongoDiscardIfUnconfirmed } from "./db-mongo-client.mjs";
export function commandKey(space, user, token) {
  if (
    space !== "live" ||
    typeof token !== "string" ||
    !token ||
    token.length > 120
  )
    throw new FleetError("Invalid operation reference.");
  return user.email + "/" + token;
}
export async function lookupReceipt(db, space, user, token) {
  const key = commandKey(space, user, token);
  if (db?.isMongo) return mongoLookupReceipt(db, space, key);
  const row = await db
    .prepare("SELECT result,at FROM fleet_commands WHERE space=? AND token=?")
    .bind(space, key)
    .first();
  if (!row) return { status: "unconfirmed" };
  const result = JSON.parse(row.result);
  if (result.discarded) return { status: "discarded" };
  return {
    status: "confirmed",
    operation: result.operation,
    id: result.id,
    at: row.at,
  };
}
export async function discardIfUnconfirmed(db, space, user, token) {
  const key = commandKey(space, user, token);
  if (db?.isMongo) return mongoDiscardIfUnconfirmed(db, space, key);
  // Whichever insert reaches D1 first wins. A delayed write cannot revive a discarded request.
  await db
    .prepare(
      "INSERT OR IGNORE INTO fleet_commands(space,token,result,at) VALUES(?,?,?,?)",
    )
    .bind(
      space,
      key,
      JSON.stringify({ discarded: true }),
      new Date().toISOString(),
    )
    .run();
  return lookupReceipt(db, space, user, token);
}
