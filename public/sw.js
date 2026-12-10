/* Dusk service worker.
 *
 * - Navigations: network first (4 s timeout), falling back to the cached page,
 *   then to the cached app shell "/", then to a tiny offline page.
 * - /_next/static, icons, images (incl. /_next/image and the free-exercise-db
 *   images on raw.githubusercontent.com): stale-while-revalidate.
 * - Everything else (Supabase API, RSC payloads, POSTs) goes straight to the network.
 *
 * Bump VERSION to drop old caches. A new worker waits until the page asks it to
 * take over ("Update available — Reload"), then claims open clients.
 * Registered with ?dev=1 in development (opt-in): /_next is never touched then,
 * so HMR keeps working.
 */
const VERSION = "v1";
const DEV = new URL(self.location.href).searchParams.has("dev");
const SHELL = `dusk-shell-${VERSION}`;
const PAGES = `dusk-pages-${VERSION}`;
const STATIC = `dusk-static-${VERSION}`;
const IMAGES = `dusk-images-${VERSION}`;
const CURRENT = [SHELL, PAGES, STATIC, IMAGES];
const PRECACHE = ["/", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-512.png"];
const MAX_IMAGES = 400;
const MAX_PAGES = 60;
const NAV_TIMEOUT_MS = 4000;
const EXERCISE_IMAGES = /^https:\/\/raw\.githubusercontent\.com\/yuhonas\/free-exercise-db\//;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then((cache) =>
      // One missing asset must not block installation.
      Promise.all(PRECACHE.map((url) => cache.add(new Request(url, { cache: "reload" })).catch(() => undefined))),
    ),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("dusk-") && !CURRENT.includes(k)).map((k) => caches.delete(k)));
      if (self.registration.navigationPreload) await self.registration.navigationPreload.enable().catch(() => undefined);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

async function trim(cacheName, max) {
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

const OFFLINE_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dusk · offline</title>
<style>body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#21152b;color:#f8f4e9;font:16px system-ui,sans-serif;text-align:center;padding:24px}p{color:#bdaec0}</style></head>
<body><div><h1>You are offline</h1><p>This page has not been opened on this device yet. Open Dusk once while online and it will work offline after that.</p><p><a style="color:#f6dbc0" href="/">Try the home screen</a></p></div></body></html>`;

async function handleNavigation(event) {
  const req = event.request;
  const pages = await caches.open(PAGES);
  const network = (async () => {
    const preload = await event.preloadResponse;
    const res = preload || (await fetch(req));
    if (res && res.ok && res.type === "basic") {
      const copy = res.clone();
      event.waitUntil(
        (async () => {
          await pages.put(req, copy.clone());
          if (new URL(req.url).pathname === "/") await (await caches.open(SHELL)).put("/", copy);
          await trim(PAGES, MAX_PAGES);
        })(),
      );
    }
    return res;
  })();

  const fallback = async () =>
    (await pages.match(req, { ignoreSearch: true })) ||
    (await caches.match("/", { cacheName: SHELL })) ||
    new Response(OFFLINE_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });

  try {
    const timeout = new Promise((resolve) => setTimeout(() => resolve(null), NAV_TIMEOUT_MS));
    const first = await Promise.race([network, timeout]);
    if (first) return first;
    // Slow network: serve the cached copy if we have one, otherwise keep waiting.
    const cached = await pages.match(req, { ignoreSearch: true });
    return cached || (await network);
  } catch {
    return fallback();
  }
}

async function staleWhileRevalidate(event, cacheName, { cors = false, max = 0 } = {}) {
  const req = event.request;
  const cache = await caches.open(cacheName);
  const key = cors ? req.url : req;
  const cached = await cache.match(key);
  const refresh = (async () => {
    try {
      // Cross-origin images: fetch with CORS so the response is cacheable (not opaque).
      const res = cors ? await fetch(req.url, { mode: "cors", credentials: "omit" }) : await fetch(req);
      if (res && res.ok && (res.type === "basic" || res.type === "cors")) {
        await cache.put(key, res.clone());
        if (max) await trim(cacheName, max);
      }
      return res;
    } catch (e) {
      if (cors) return fetch(req); // last try as a plain (opaque) request, not cached
      throw e;
    }
  })();
  if (cached) {
    event.waitUntil(refresh.catch(() => undefined));
    return cached;
  }
  return refresh;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    const p = url.pathname;
    if (p.startsWith("/_next/webpack-hmr") || p.startsWith("/__nextjs")) return;
    if (DEV && p.startsWith("/_next/")) return;
    if (req.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) return;

    if (req.mode === "navigate") {
      event.respondWith(handleNavigation(event));
      return;
    }
    if (p.startsWith("/_next/static/")) {
      event.respondWith(staleWhileRevalidate(event, STATIC));
      return;
    }
    if (p.startsWith("/_next/image") || p.startsWith("/icons/") || req.destination === "image") {
      event.respondWith(staleWhileRevalidate(event, IMAGES, { max: MAX_IMAGES }));
      return;
    }
    if (p === "/manifest.webmanifest" || p === "/favicon.ico" || p.startsWith("/icon") || p.startsWith("/apple-icon")) {
      event.respondWith(staleWhileRevalidate(event, SHELL));
      return;
    }
    return;
  }

  if (EXERCISE_IMAGES.test(req.url)) {
    event.respondWith(staleWhileRevalidate(event, IMAGES, { cors: true, max: MAX_IMAGES }));
  }
});
