import handler from "vinext/server/fetch-handler";
import { runWithConnectorBinding } from "../lib/connector-context";
import type { ConnectorBinding } from "../lib/connector-contract.mjs";

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext<{ CONNECTORS?: ConnectorBinding }>) {
    const url = new URL(request.url);
    const scopes = url.searchParams.getAll("space");
    // Retired bookmarks may contain an ID also used in Live. Drop their hash.
    if (url.pathname === "/" && scopes.some((scope) => scope !== "live")) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Unknown workspace.", { status: 400, headers: { "Cache-Control": "private, no-store" } });
      }
      return new Response(null, { status: 303, headers: {
        Location: "/?space=live#dashboard",
        "Cache-Control": "private, no-store",
      } });
    }
    let binding = ctx.props?.CONNECTORS;
    // Local preview emulates the same request-scoped capability. This branch and
    // the auxiliary service binding are absent from production builds.
    if (import.meta.env.DEV && !binding && env.CONNECTORS) {
      const preview = env.CONNECTORS;
      const expiresAt = Date.now() + 60_000;
      binding = {
        async getContext() {
          if (Date.now() >= expiresAt) return { status: "request_context_expired" };
          return preview.getContext?.() ?? { status: "binding_unavailable" };
        },
        async invoke(connectorId, actionName, args) {
          if (Date.now() >= expiresAt) {
            return { status: "request_context_expired", message: "This request has expired. Please try again." };
          }
          return preview.invoke(connectorId, actionName, args);
        },
      };
    }
    const response = await runWithConnectorBinding(binding, () => handler.fetch(request, env, ctx));
    const path = url.pathname;
    if (path.startsWith("/api/") || path.startsWith("/mobile/") || path === "/" ||
        response.headers.get("content-type")?.includes("text/x-component")) {
      const privateResponse = new Response(response.body, response);
      privateResponse.headers.set("Cache-Control", "private, no-store");
      privateResponse.headers.set("Referrer-Policy", "no-referrer");
      return privateResponse;
    }
    return response;
  },
};

export default worker;
