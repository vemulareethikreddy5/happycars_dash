import { database, failure, sameOrigin } from "../../../../lib/access";
import {
  mongoSetupOwner,
  mongoCreateSession,
} from "../../../../lib/db-mongo.mjs";
import { buildSessionCookie } from "../../../../lib/auth-cookie.js";
import { FleetError } from "../../../../lib/commands.mjs";

export const dynamic = "force-dynamic";

export async function POST(req) {
  try {
    sameOrigin(req);
    const db = database();
    if (!db.direct) {
      throw new FleetError("Direct MongoDB Atlas connection is required.", 503);
    }
    const body = await req.json().catch(() => ({}));
    const user = await mongoSetupOwner(db, {
      identifier: body.username || body.email || "",
      name: body.name || "Owner",
      password: body.password || "",
    });
    const { token, expiresAt } = await mongoCreateSession(db, user);
    return Response.json(
      { ok: true, user },
      {
        status: 201,
        headers: {
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
          "Set-Cookie": buildSessionCookie(token, expiresAt),
        },
      },
    );
  } catch (e) {
    return failure(e);
  }
}
