import { database, respond, failure } from "../../../../lib/access";
import {
  mongoGetSessionUser,
  mongoHasAnyPassword,
} from "../../../../lib/db-mongo.mjs";
import { readCookie, SESSION_COOKIE } from "../../../../lib/auth-cookie.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  try {
    const db = database();
    if (!db.direct) {
      return respond({ authenticated: false, needsSetup: false, user: null });
    }
    const token = readCookie(req.headers.get("cookie"), SESSION_COOKIE);
    const user = token ? await mongoGetSessionUser(db, token) : null;
    const needsSetup = user ? false : !(await mongoHasAnyPassword(db));
    return respond({ authenticated: Boolean(user), needsSetup, user });
  } catch (e) {
    return failure(e);
  }
}
