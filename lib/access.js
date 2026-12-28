import { FleetError } from "./commands.mjs";
import {
  createMongoHandle,
  mongoGetSessionUser,
} from "./db-mongo.mjs";
import {
  createMongoBridgeHandle,
  mongoClaimOwnerIfEmpty,
  mongoFindStaffForActor,
  mongoBindStaffUserId,
} from "./db-mongo-client.mjs";
import { readCookie, SESSION_COOKIE } from "./auth-cookie.js";

const env = process.env;
const isDev = process.env.NODE_ENV === "development";

export const database = () => {
  const mongoUri = env.MONGODB_URI;
  if (mongoUri) {
    return createMongoHandle(mongoUri, env.MONGODB_DB || "happycars");
  }
  const bridgeUrl = env.MONGO_BRIDGE_URL;
  if (bridgeUrl) {
    return createMongoBridgeHandle(bridgeUrl);
  }
  if (!env.DB) throw new FleetError("Fleet database is unavailable.", 503);
  return env.DB;
};
export const bucket = () => {
  if (!env.BUCKET)
    throw new FleetError("Evidence storage is unavailable.", 503);
  return env.BUCKET;
};
export async function actor(headers) {
  const db = database();

  // 1. Check MongoDB Atlas session cookie (primary auth for Vercel / standalone)
  const token = readCookie(headers.get("cookie"), SESSION_COOKIE);
  if (token && db.direct) {
    const sessionUser = await mongoGetSessionUser(db, token);
    if (sessionUser) {
      return sessionUser;
    }
  }

  // 2. Fallback to OpenAI Sites headers (if running inside OpenAI Sites / bridge)
  let uid = headers.get("oai-authenticated-user-id"),
    email = headers.get("oai-authenticated-user-email")?.trim().toLowerCase();
  let name = headers.get("oai-authenticated-user-full-name") || "";
  if (!uid || !email) {
    if (isDev && !db.direct) {
      uid = "local-preview-operator";
      email = "operator@preview.invalid";
      name = "Local operator";
    } else
      throw new FleetError("Sign in to open the private fleet desk.", 401);
  }
  if (
    name &&
    headers.get("oai-authenticated-user-full-name-encoding") ===
      "percent-encoded-utf-8"
  )
    try {
      name = decodeURIComponent(name);
    } catch {}
  name = name || email.split("@")[0];
  // A configured owner can claim the first seat even after Site viewers are added.
  const ownerEmail = String(env.FLEET_OWNER_EMAIL || "")
    .trim()
    .toLowerCase();
  if (isDev || (ownerEmail && email === ownerEmail)) {
    if (db.isMongo) {
      await mongoClaimOwnerIfEmpty(db, email, uid, name);
    } else {
      await db
        .prepare(
          "INSERT OR IGNORE INTO fleet_staff(email,user_id,name,role) SELECT ?,?,?,'Owner' WHERE NOT EXISTS (SELECT 1 FROM fleet_staff)",
        )
        .bind(email, uid, name)
        .run();
    }
  }
  const staff = db.isMongo
    ? await mongoFindStaffForActor(db, uid, email)
    : await db
        .prepare(
          "SELECT email,user_id,name,role FROM fleet_staff WHERE user_id=? OR (email=? AND user_id IS NULL) ORDER BY user_id IS NULL LIMIT 1",
        )
        .bind(uid, email)
        .first();
  if (!staff)
    throw new FleetError(
      "Ask the owner to add your staff email to this fleet workspace.",
      403,
    );
  if (!staff.user_id) {
    if (db.isMongo) {
      await mongoBindStaffUserId(db, staff.email, uid);
    } else {
      await db
        .prepare(
          "UPDATE fleet_staff SET user_id=? WHERE email=? AND user_id IS NULL",
        )
        .bind(uid, email)
        .run();
    }
  }
  return { email: staff.email, name: staff.name, role: staff.role };
}
export function respond(obj, status = 200) {
  return Response.json(obj, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
export function failure(err) {
  if (!(err instanceof FleetError))
    console.error("Fleet request error", err?.message);
  return respond(
    {
      error:
        err instanceof FleetError
          ? err.message
          : "Could not access the fleet workspace. Please retry.",
    },
    err instanceof FleetError ? err.status : 500,
  );
}
export function sameOrigin(request) {
  if (request.headers.get("sec-fetch-site") === "cross-site")
    throw new FleetError("Open this action from the fleet desk.", 403);
}

export function forViewer(snapshot, user) {
  if (user.role === "Owner" || user.role === "Booking desk")
    return { ...snapshot, user };
  if (user.role === "Handover")
    return {
      ...snapshot,
      user,
      state: {
        ...snapshot.state,
        edits: [],
        bookings: snapshot.state.bookings.map((b) => ({
          ...b,
          media: b.media.filter((m) => m.kind !== "Payment screenshot"),
        })),
      },
    };
  const state = {
    ...snapshot.state,
    edits: [],
    cars: snapshot.state.cars.map((c) => ({ ...c, gpsId: "", gpsLink: "" })),
    customers: snapshot.state.customers.map((c) => ({
      ...c,
      dl: "",
      media: [],
      address: "",
    })),
    bookings: snapshot.state.bookings.map((b) => ({
      ...b,
      handover: b.handover
        ? { ...b.handover, reference1: "", reference2: "", agreement: "" }
        : null,
      media: b.media.filter((m) => m.kind === "Payment screenshot"),
    })),
  };
  return { ...snapshot, state, user };
}
