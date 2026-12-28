import {
  actor,
  database,
  respond,
  failure,
  sameOrigin,
} from "../../../lib/access";
import { FleetError } from "../../../lib/commands.mjs";
import {
  mongoListStaff,
  mongoGetStaffRole,
  mongoDeleteStaff,
  mongoUpsertStaff,
} from "../../../lib/db-mongo-client.mjs";
import { mongoSetStaffPassword } from "../../../lib/db-mongo.mjs";
export const dynamic = "force-dynamic";
async function roles(req) {
  const user = await actor(req.headers);
  if (user.role !== "Owner")
    throw new FleetError("Owner access required.", 403);
  return database();
}
const all = async (db) =>
  db.isMongo
    ? mongoListStaff(db)
    : (
        await db
          .prepare("SELECT email,name,role FROM fleet_staff ORDER BY name")
          .all()
      ).results;
export async function GET(req) {
  try {
    const db = await roles(req);
    return respond({ staff: await all(db) });
  } catch (e) {
    return failure(e);
  }
}
export async function POST(req) {
  try {
    sameOrigin(req);
    const db = await roles(req),
      v = await req.json(),
      email = String(v.email || "")
        .trim()
        .toLowerCase(),
      name = String(v.name || "")
        .trim()
        .slice(0, 120);
    if (
      !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
      !name ||
      !["Booking desk", "Handover", "Accounts"].includes(v.role)
    )
      throw new FleetError("Enter a staff name, email and role.");
    const old = db.isMongo
      ? { role: await mongoGetStaffRole(db, email) }
      : await db
          .prepare("SELECT role FROM fleet_staff WHERE email=?")
          .bind(email)
          .first();
    if (old?.role === "Owner")
      throw new FleetError("The workspace owner keeps owner access.");
    if (v.remove) {
      if (db.isMongo) await mongoDeleteStaff(db, email);
      else
        await db
          .prepare("DELETE FROM fleet_staff WHERE email=? AND role<>'Owner'")
          .bind(email)
          .run();
    } else {
      if (db.isMongo) {
        await mongoUpsertStaff(db, email, name, v.role);
        if (db.direct && v.password) {
          await mongoSetStaffPassword(db, email, v.password);
        }
      } else
        await db
          .prepare(
            "INSERT INTO fleet_staff(email,name,role) VALUES(?,?,?) ON CONFLICT(email) DO UPDATE SET name=excluded.name,role=excluded.role WHERE fleet_staff.role<>'Owner'",
          )
          .bind(email, name, v.role)
          .run();
    }
    return respond({ staff: await all(db) });
  } catch (e) {
    return failure(e);
  }
}
