import { headers } from "next/headers";
import { actor, database, forViewer } from "../lib/access";
import { readState } from "../lib/storage.mjs";
import Desk from "../ui/App";
export const dynamic = "force-dynamic";
export default async function Page() {
  try {
    const user = await actor(await headers());
    const snap = await readState(database(), "live");
    return <Desk initial={forViewer(snap, user)} asOf={Date.now()} />;
  } catch (e) {
    return (
      <main className="access-screen">
        <img src="/favicon.svg" width="50" alt="Happy Cars" />
        <h1>Happy Cars Hyderabad</h1>
        <p>
          {e.status === 401
            ? "Sign in to open the private fleet desk."
            : e.status === 403
              ? e.message
              : "The fleet desk is loading. Reopen the dashboard to reconnect."}
        </p>
        <a
          className="btn primary"
          href={e.status === 401 ? "/signin-with-chatgpt?return_to=%2F" : "/"}
          target="_top"
        >
          {e.status === 401 ? "Sign in with ChatGPT" : "Reopen dashboard"}
        </a>
      </main>
    );
  }
}
