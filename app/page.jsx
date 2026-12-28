import { headers } from "next/headers";
import { actor, database, forViewer } from "../lib/access";
import { mongoHasAnyPassword } from "../lib/db-mongo.mjs";
import { readState } from "../lib/storage.mjs";
import Desk from "../ui/App";
import LoginForm from "../components/LoginForm";
export const dynamic = "force-dynamic";
export default async function Page() {
  try {
    const user = await actor(await headers());
    const snap = await readState(database(), "live");
    return <Desk initial={forViewer(snap, user)} asOf={Date.now()} />;
  } catch (e) {
    if (e.status === 401) {
      let needsSetup = false;
      try {
        const db = database();
        if (db.direct) {
          needsSetup = !(await mongoHasAnyPassword(db));
        }
      } catch {
        needsSetup = false;
      }
      return <LoginForm needsSetup={needsSetup} returnTo="/" />;
    }
    return (
      <main className="access-screen">
        <img src="/favicon.svg" width="50" alt="Happy Cars" />
        <h1>Happy Cars Hyderabad</h1>
        <p>
          {e.status === 403
            ? e.message
            : "The fleet desk is loading. Reopen the dashboard to reconnect."}
        </p>
        <a className="btn primary" href="/" target="_top">
          Reopen dashboard
        </a>
      </main>
    );
  }
}
