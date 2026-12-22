import { headers } from "next/headers";
import { actor } from "../../../lib/access";
import { NONCE, callbackAddress } from "../../../lib/mobile-links.mjs";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Return to the mobile app · Happy Cars Hyderabad",
  referrer: "no-referrer",
};
export default async function Connect({ searchParams }) {
  const state = (await searchParams)?.state;
  if (typeof state !== "string" || !NONCE.test(state))
    return (
      <main className="access-screen">
        <h1>Open Happy Cars on your phone</h1>
        <p>Start sign-in from the staff app to continue.</p>
      </main>
    );
  try {
    await actor(await headers());
  } catch (error) {
    const path = "/mobile/connect?state=" + state;
    return (
      <main className="access-screen">
        <h1>Private fleet desk</h1>
        <p>
          {error.status === 403
            ? error.message
            : "Sign in to connect the staff app."}
        </p>
        {error.status === 401 && (
          <a
            target="_top"
            className="btn primary"
            href={"/signin-with-chatgpt?return_to=" + encodeURIComponent(path)}
          >
            Sign in with ChatGPT
          </a>
        )}
      </main>
    );
  }
  return (
    <main className="access-screen">
      <img src="/pwa/icon-192.png" width="56" height="56" alt="Happy Cars" />
      <h1>Return to Happy Cars</h1>
      <p>
        Your staff account is ready. Continue in the app to open the private
        desk.
      </p>
      <a className="btn primary" href={callbackAddress(state)} rel="noreferrer">
        Continue in Happy Cars
      </a>
    </main>
  );
}
