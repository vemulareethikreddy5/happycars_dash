import { database } from "../../lib/access";
import { mongoDeleteSession } from "../../lib/db-mongo.mjs";
import {
  readCookie,
  SESSION_COOKIE,
  buildClearSessionCookie,
} from "../../lib/auth-cookie.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  try {
    const token = readCookie(req.headers.get("cookie"), SESSION_COOKIE);
    if (token) {
      const db = database();
      if (db.direct) {
        await mongoDeleteSession(db, token);
      }
    }
  } catch {}
  const url = new URL("/", req.url);
  return new Response(null, {
    status: 302,
    headers: {
      Location: url.toString(),
      "Cache-Control": "private, no-store",
      "Set-Cookie": buildClearSessionCookie(),
    },
  });
}
