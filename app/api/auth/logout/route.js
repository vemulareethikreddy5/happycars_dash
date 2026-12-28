import { database, failure, sameOrigin } from "../../../../lib/access";
import { mongoDeleteSession } from "../../../../lib/db-mongo.mjs";
import {
  readCookie,
  SESSION_COOKIE,
  buildClearSessionCookie,
} from "../../../../lib/auth-cookie.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    sameOrigin(req);
    const token = readCookie(req.headers.get("cookie"), SESSION_COOKIE);
    if (token) {
      const db = database();
      if (db.direct) {
        await mongoDeleteSession(db, token);
      }
    }
    return Response.json(
      { ok: true },
      {
        status: 200,
        headers: {
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "Set-Cookie": buildClearSessionCookie(),
        },
      },
    );
  } catch (e) {
    return failure(e);
  }
}
