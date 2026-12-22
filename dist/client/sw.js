/* This cache contains only public artwork and an empty offline screen. */
const CACHE_PREFIX = "happy-cars-shell-";
const CACHE_NAME = CACHE_PREFIX + "1.2.0-1";
// The production host serves static HTML at its extensionless canonical URL.
const OFFLINE = "/pwa/offline";
const ASSETS = new Map([
  [OFFLINE, "text/html"],
  ["/pwa/icon-192.png", "image/png"],
  ["/pwa/icon-512.png", "image/png"],
  ["/pwa/maskable-192.png", "image/png"],
  ["/pwa/maskable-512.png", "image/png"],
  ["/pwa/apple-touch-icon.png", "image/png"],
]);
self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      for (const [path, type] of ASSETS) {
        const url = new URL(path, self.location.origin).href;
        const response = await fetch(url, {
          credentials: "same-origin",
          cache: "reload",
          redirect: "error",
        });
        if (
          !response.ok ||
          response.redirected ||
          response.url !== url ||
          !response.headers.get("content-type")?.toLowerCase().startsWith(type)
        ) {
          throw new Error("Fleet shell resource is unavailable");
        }
        if (
          path === OFFLINE &&
          !(await response.clone().text()).includes(
            '<html lang="en-IN" data-happy-cars-offline-shell>',
          )
        ) {
          throw new Error("Offline shell unavailable");
        }
        await cache.put(url, response);
      }
      await self.skipWaiting();
    })(),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith(CACHE_PREFIX) && name !== CACHE_NAME)
          await caches.delete(name);
      }
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (!url.search && ASSETS.has(url.pathname)) {
    event.respondWith(
      caches
        .open(CACHE_NAME)
        .then(async (cache) => (await cache.match(req.url)) || fetch(req)),
    );
    return;
  }
  if (req.mode === "navigate" && url.pathname === "/") {
    event.respondWith(
      fetch(req, { cache: "no-store" }).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        return (
          (await cache.match(new URL(OFFLINE, self.location.origin).href)) ||
          Response.error()
        );
      }),
    );
  }
});
