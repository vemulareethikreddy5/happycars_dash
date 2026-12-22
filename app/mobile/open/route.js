import { workspacePath } from "../../../lib/mobile-links.mjs";
export const dynamic = "force-dynamic";
// Keep the intended desk section across a top-level, hosted sign-in redirect.
export function GET(req) {
  const url = new URL(req.url);
  const target = workspacePath(
    url.searchParams.get("task"),
    url.searchParams.get("space"),
  );
  return new Response(null, {
    status: 303,
    headers: { Location: target, "Cache-Control": "private, no-store" },
  });
}
