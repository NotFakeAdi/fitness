/* Dusk service worker.
 *
 * - Navigations: network first (4 s timeout), falling back to the cached page,
 *   then to the cached app shell "/dashboard", then to a tiny offline page.
 *   Redirected responses (e.g. proxy.ts sending a signed-out user to /login)
 *   are never cached.
 * - /_next/static, icons, images (incl. /_next/image and the free-exercise-db
 *   images on raw.githubusercontent.com): stale-while-revalidate.
 * - Everything else (Supabase API, RSC payloads, POSTs) goes straight to the network.
 * - Never cached (privacy on shared devices): /admin, /auth/*, /login,
 *   /reset-password, /api/* and any response marked Cache-Control: no-store.
 *   Signing out also deletes every dusk-* cache (src/lib/pwa/clear-caches.ts).
 *
 * Bump VERSION to drop old caches. A new worker waits until the page asks it to
 * take over ("Update available — Reload"), then claims open clients.
 * Registered with ?dev=1 in development (opt-in): /_next is never touched then,
 * so HMR keeps working.
 */
// v4: stop caching per-user pages (/admin, auth pages); drops v3 caches that may hold them.
const VERSION = "v4";
const APP_HOME = "/dashboard";
const DEV = new URL(self.location.href).searchParams.has("dev");
const SHELL = `dusk-shell-${VERSION}`;
const PAGES = `dusk-pages-${VERSION}`;
const STATIC = `dusk-static-${VERSION}`;
const IMAGES = `dusk-images-${VERSION}`;
const CURRENT = [SHELL, PAGES, STATIC, IMAGES];
const PRECACHE = [APP_HOME, "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", "/icons/maskable-512.png"];
const MAX_IMAGES = 400;
const MAX_PAGES = 60;
const NAV_TIMEOUT_MS = 4000;
const EXERCISE_IMAGES = /^https:\/\/raw\.githubusercontent\.com\/yuhonas\/free-exercise-db\//;
/** Same-origin paths whose pages hold per-user data or auth state: network only, never stored. */
const NO_CACHE_PATHS = /^\/(?:admin|auth|api|login|reset-password)(?:\/|$)/;
const isNoStore = (res) => /no-store/i.test(res.headers.get("Cache-Control") || "");

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL).then((cache) =>
      // One missing asset must not block installation.
      Promise.all(
        PRECACHE.map(async (url) => {
          try {
            const res = await fetch(new Request(url, { cache: "reload" }));
            if (res.ok && !res.redirected) await cache.put(url, res);
          } catch {
            // ignore
          }
        }),
      ),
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
<meta name="theme-color" content="#141716"><style>*{box-sizing:border-box}body{margin:0;min-height:100dvh;display:grid;place-items:center;background:#141716;color:#f3f5ec;font:16px/1.5 system-ui,sans-serif;text-align:center;padding:24px}main{max-width:26rem;border:1px solid #404842;background:#222724;border-radius:24px;padding:28px 24px}h1{margin:0 0 8px;font-size:1.25rem}p{margin:0;color:#b6c0b8}a{display:inline-flex;align-items:center;justify-content:center;min-height:44px;margin-top:20px;padding:0 20px;border-radius:12px;background:#c7f36b;color:#141716;font-weight:600;text-decoration:none}a:focus-visible{outline:2px solid #c7f36b;outline-offset:2px}</style></head>
<body><main><h1>You are offline</h1><p>This page has not been opened on this device yet. Open Dusk once while online and it will work offline after that.</p><a href="/dashboard">Try the home screen</a></main></body></html>`;

const offlineResponse = () =>
  new Response(OFFLINE_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });

async function handleNavigation(event) {
  const req = event.request;
  const pages = await caches.open(PAGES);
  const network = (async () => {
    const preload = await event.preloadResponse;
    const res = preload || (await fetch(req));
    if (res && res.ok && res.type === "basic" && !res.redirected && !isNoStore(res)) {
      const copy = res.clone();
      event.waitUntil(
        (async () => {
          await pages.put(req, copy.clone());
          if (new URL(req.url).pathname === APP_HOME) await (await caches.open(SHELL)).put(APP_HOME, copy);
          await trim(PAGES, MAX_PAGES);
        })(),
      );
    }
    return res;
  })();

  const fallback = async () =>
    (await pages.match(req, { ignoreSearch: true })) ||
    (await caches.match(APP_HOME, { cacheName: SHELL })) ||
    offlineResponse();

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

    if (NO_CACHE_PATHS.test(p)) {
      // Straight to the network, never cached (use the preload so it is not wasted).
      // Offline: show the offline page instead of the browser's network error.
      if (req.mode === "navigate")
        event.respondWith(
          (async () => {
            try {
              return (await event.preloadResponse) || (await fetch(req));
            } catch {
              return offlineResponse();
            }
          })(),
        );
      return;
    }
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
