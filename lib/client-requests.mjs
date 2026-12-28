import { digest, canonical } from "./fingerprint.mjs";
// Only an opaque operation reference and hashes survive a device restart. Form values,
// images and customer data are never written to local storage or an offline queue.
const memory = new Map();
const inflight = new Map();
let volatileOnly = false;
function read(key) {
  if (!volatileOnly) {
    try {
      return localStorage.getItem(key);
    } catch {
      volatileOnly = true;
    }
  }
  return memory.get(key);
}
function write(key, value) {
  if (value === null) memory.delete(key);
  else memory.set(key, value);
  if (!volatileOnly) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      volatileOnly = true;
    }
  }
}
function changed() {
  if (typeof window !== "undefined")
    window.dispatchEvent(new Event("hc-pending-changed"));
}
async function scopeKey(scope) {
  return "hc-request-" + (await digest(scope));
}
export function isPendingInflight(token) {
  return inflight.has(token);
}
export async function pendingRequest(scope) {
  const raw = read(await scopeKey(scope));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}
export async function clearRequest(scope, token) {
  const key = await scopeKey(scope);
  function clear() {
    if (JSON.parse(read(key) || "null")?.token === token) {
      write(key, null);
      changed();
    }
  }
  if (globalThis.navigator?.locks) await navigator.locks.request(key, clear);
  else clear();
}
export async function runConfirmed(scope, op, identity, send) {
  const key = await scopeKey(scope);
  async function allocate() {
    let salt = read("hc-request-salt");
    if (!salt) {
      salt = crypto.randomUUID();
      write("hc-request-salt", salt);
    }
    const hash = await digest(salt + JSON.stringify(canonical([op, identity])));
    const existing = JSON.parse(read(key) || "null");
    if (existing && existing.hash !== hash)
      throw Error(
        "A previous save still needs confirmation. Close this form and check its receipt before starting a different change.",
      );
    const token = existing?.token || crypto.randomUUID();
    write(key, JSON.stringify({ token, hash }));
    changed();
    return token;
  }
  const token = globalThis.navigator?.locks
    ? await navigator.locks.request(key, allocate)
    : await allocate();
  if (inflight.has(token)) return inflight.get(token);
  const action = (async () => {
    try {
      const result = await send(token);
      await clearRequest(scope, token);
      return result;
    } catch (e) {
      if (e.definitive) {
        await clearRequest(scope, token);
        throw e;
      }
      throw Error(
        "The desk has not confirmed this save. Retry the same action or check its receipt.",
      );
    } finally {
      inflight.delete(token);
      changed();
    }
  })();
  inflight.set(token, action);
  return action;
}
export async function privateJSON(url, options = {}) {
  const response = await fetch(url, {
    credentials: "same-origin",
    cache: "no-store",
    ...options,
  });
  const json = response.headers
    .get("content-type")
    ?.includes("application/json");
  if (
    response.status === 401 ||
    (!json && (response.redirected || [200, 403].includes(response.status))) ||
    (response.status === 403 &&
      !options.method &&
      url.startsWith("/api/workspace"))
  ) {
    if (typeof window !== "undefined")
      window.dispatchEvent(new Event("hc-session-ended"));
    throw Error("Your staff session has ended.");
  }
  if (!json) {
    const error = Error(
      response.status === 413
        ? "File is too large for a single upload (max 4 MB)."
        : "The fleet desk could not confirm the request. Reconnect and retry.",
    );
    if (response.status === 413) error.definitive = true;
    throw error;
  }
  const data = await response.json();
  if (!response.ok) {
    const error = Error(
      data.error || "The fleet desk could not save this change.",
    );
    error.definitive =
      response.status >= 400 &&
      response.status < 500 &&
      ![408, 429].includes(response.status);
    throw error;
  }
  return data;
}
