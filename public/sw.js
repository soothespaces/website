/*
 * Soothe Spaces service worker. Hand-written on purpose: it is small, and
 * every caching rule should be readable in one place. The rules are written
 * up in docs/technical/architecture.md ("Installable app and offline").
 * Registered in production only, by src/features/pwa/service-worker.tsx.
 *
 * What it does:
 * - /_next/static (content-hashed, never changes): cache first.
 * - A short list of public, prerendered pages (/map, /help, ...): network
 *   first, so a new deploy shows up on the next load; the last copy is kept
 *   for offline.
 * - Map data the user has already looked at (basemap styles, tiles, glyphs,
 *   sprites; campus and floor-plan GeoJSON): network first, the copy kept
 *   for offline, a capped number of entries.
 * - A navigation that fails with nothing cached gets the /offline page.
 *   /login and /admin pages get that too, but are never stored.
 *
 * What it never touches (the browser handles these as if there were no
 * service worker): anything but GET; /auth and /api; anything else under
 * /login or /admin that isn't a page load; Next's RSC requests; and every
 * other origin except the two map tile hosts, which includes Supabase.
 * Nothing that depends on who is signed in is ever stored.
 *
 * Bump VERSION (or DATA_VERSION, for the map caches) when a change here
 * needs old caches thrown away: a new cache layout, or a rule that stored
 * something it shouldn't have. Any edit to this file reaches browsers on
 * their next page load; activating the new worker deletes every soothe-*
 * cache it doesn't use.
 */

const VERSION = "v1";
// Map data doesn't depend on the build or on these rules, so it has its own
// version: bumping VERSION keeps the map someone has already looked at.
const DATA_VERSION = "v1";

const CACHE = {
  // The offline page, icons and manifest, stored at install.
  shell: `soothe-shell-${VERSION}`,
  // /_next/static: JS, CSS and fonts.
  static: `soothe-static-${VERSION}`,
  // HTML of the pages in PAGES, keyed by path without the query.
  pages: `soothe-pages-${VERSION}`,
  // Same-origin map data from public/: campus-map/ and floor-plans/.
  mapData: `soothe-map-data-${DATA_VERSION}`,
  // Basemap style JSON, tiles, glyphs and sprites from the tile hosts.
  tiles: `soothe-tiles-${DATA_VERSION}`,
};

// Oldest entries go first once a cache passes its limit. Campus GeoJSON runs
// to 11 MB a file, and a basemap tile is about 10 to 100 kB.
const LIMIT = {
  [CACHE.shell]: 30,
  [CACHE.static]: 400,
  [CACHE.pages]: 20,
  [CACHE.mapData]: 80,
  [CACHE.tiles]: 800,
};

const OFFLINE_URL = "/offline";

const SHELL_ASSETS = [
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/maskable-512.png",
  "/apple-touch-icon.png",
  "/favicon.ico",
];

// Prerendered pages that look the same for everyone. Anything signed-in
// users see differently is drawn in the browser, so their HTML is safe to
// keep. A page that starts rendering per-user HTML must come off this list.
const PAGES = new Set(["/", "/map", "/help", "/privacy", "/terms", "/settings", OFFLINE_URL]);

// Same-origin paths left entirely to the network: sign-in callbacks, route
// handlers, and the worker script itself.
const NETWORK_ONLY = /^\/(auth|api)(\/|$)|^\/sw\.js$/;

// Pages that may show who is signed in, or admin data. A failed page load
// still gets the offline page; nothing here is ever stored.
const NEVER_STORE = /^\/(login|admin|admins-only)(\/|$)/;

// Map styles, tiles, glyphs and sprites (src/features/map/config.ts).
const TILE_HOSTS = new Set(["api.maptiler.com", "tiles.openfreemap.org"]);

/**
 * Decides how a request is handled: null leaves it to the browser,
 * otherwise { strategy, cache }.
 */
function routeRequest(request) {
  if (request.method !== "GET") return null;
  // Range requests get partial responses, which can't be cached whole.
  if (request.headers.has("range")) return null;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    if (url.protocol === "https:" && TILE_HOSTS.has(url.hostname)) {
      return { strategy: "network-first", cache: CACHE.tiles };
    }
    return null;
  }

  const path = url.pathname;
  if (NETWORK_ONLY.test(path)) return null;
  if (NEVER_STORE.test(path)) {
    return request.mode === "navigate" ? { strategy: "page", cache: null } : null;
  }
  // Flight data for client-side navigation and prefetch. It varies by
  // request headers; when it fails offline, Next falls back to a full page
  // load, which is handled below.
  if (request.headers.has("rsc") || url.searchParams.has("_rsc")) return null;

  if (path.startsWith("/_next/static/")) {
    return { strategy: "cache-first", cache: CACHE.static };
  }
  if (request.mode === "navigate") {
    return PAGES.has(path)
      ? { strategy: "page", cache: CACHE.pages }
      : { strategy: "page", cache: null };
  }
  if (path.startsWith("/campus-map/") || path.startsWith("/floor-plans/")) {
    return { strategy: "network-first", cache: CACHE.mapData };
  }
  if (SHELL_ASSETS.includes(path)) {
    return { strategy: "stale-while-revalidate", cache: CACHE.shell };
  }
  return null;
}

// Only whole, successful, readable responses are stored. Opaque responses
// (no CORS) are refused: their size can't be checked and counts large
// against the storage quota.
function isStorable(response) {
  return (
    response.status === 200 &&
    (response.type === "basic" || response.type === "cors") &&
    !/no-store/i.test(response.headers.get("cache-control") || "")
  );
}

function isHtml(response) {
  return /^text\/html/i.test(response.headers.get("content-type") || "");
}

// The pages cache ignores the query: /map?panel=hours is the same HTML as
// /map, and the page reads the query in the browser.
function pageKey(url) {
  return new URL(url).origin + new URL(url).pathname;
}

const putsSinceTrim = new Map();

async function store(cacheName, key, response) {
  try {
    const cache = await caches.open(cacheName);
    await cache.put(key, response);
    const puts = (putsSinceTrim.get(cacheName) || 0) + 1;
    putsSinceTrim.set(cacheName, puts);
    if (puts >= 20) {
      putsSinceTrim.set(cacheName, 0);
      await trim(cacheName, LIMIT[cacheName]);
    }
  } catch (error) {
    // Most likely over the storage quota: make room for next time.
    if (LIMIT[cacheName]) await trim(cacheName, Math.floor(LIMIT[cacheName] / 2)).catch(() => {});
    console.warn("[sw] could not cache", key, error);
  }
}

// Cache keys come back oldest first, and putting a key again moves it to the
// end, so this drops the least recently stored entries.
async function trim(cacheName, limit) {
  if (!limit) return;
  const cache = await caches.open(cacheName);
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - limit))) {
    await cache.delete(key);
  }
}

async function cacheFirst(event, cacheName) {
  const cached = await caches.match(event.request, { cacheName });
  if (cached) return cached;
  const response = await fetch(event.request);
  if (isStorable(response)) event.waitUntil(store(cacheName, event.request, response.clone()));
  return response;
}

async function networkFirst(event, cacheName) {
  try {
    const response = await fetch(event.request);
    if (isStorable(response)) event.waitUntil(store(cacheName, event.request, response.clone()));
    return response;
  } catch (error) {
    const cached = await caches.match(event.request, { cacheName });
    if (cached) return cached;
    throw error;
  }
}

async function staleWhileRevalidate(event, cacheName) {
  const cached = await caches.match(event.request, { cacheName });
  const network = fetch(event.request).then((response) => {
    if (isStorable(response)) return store(cacheName, event.request, response.clone()).then(() => response);
    return response;
  });
  if (cached) {
    event.waitUntil(network.catch(() => {}));
    return cached;
  }
  return network;
}

async function page(event, cacheName) {
  const { request } = event;
  try {
    const response = await fetch(request);
    if (cacheName && isStorable(response) && !response.redirected && isHtml(response)) {
      event.waitUntil(store(cacheName, pageKey(request.url), response.clone()));
    }
    return response;
  } catch {
    const cached = cacheName ? await caches.match(pageKey(request.url), { cacheName }) : undefined;
    return cached || (await offlinePage());
  }
}

async function offlinePage() {
  const cached = await caches.match(OFFLINE_URL, { cacheName: CACHE.shell });
  if (cached) return cached;
  // Install stores the real page, so this only shows if storage was cleared.
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>You're offline · Soothe Spaces</title>
<style>:root{color-scheme:light dark;font-family:system-ui,sans-serif;background:#fff;color:#171717}@media(prefers-color-scheme:dark){:root{background:#0a0a0a;color:#ededed}}main{max-width:32rem;margin:4rem auto;padding:0 1rem;line-height:1.5}a{color:inherit}</style>
<main><h1>You're offline</h1><p>Soothe Spaces can't reach the internet right now. When you're connected again, <a href="">try again</a>.</p></main></html>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  // A DevTools quirk: only-if-cached is only valid for same-origin mode.
  if (request.cache === "only-if-cached" && request.mode !== "same-origin") return;

  const route = routeRequest(request);
  if (!route) return;

  const handlers = {
    "cache-first": cacheFirst,
    "network-first": networkFirst,
    "stale-while-revalidate": staleWhileRevalidate,
    page,
  };
  event.respondWith(
    handlers[route.strategy](event, route.cache).catch(() => Response.error()),
  );
});

// Every /_next/static URL a page refers to: its CSS, scripts and preloaded
// fonts. Flight data inside the HTML escapes quotes as \", hence the stop at
// a backslash.
function staticAssetsIn(html) {
  const found = html.match(/\/_next\/static\/[^"'\s<>\\)]+/g) || [];
  return [...new Set(found.map((url) => url.replace(/&amp;/g, "&")))];
}

async function precacheOfflinePage() {
  const response = await fetch(OFFLINE_URL, { cache: "reload" });
  if (!response.ok) throw new Error(`${OFFLINE_URL} answered ${response.status}`);
  const html = await response.clone().text();
  // Everything the offline page needs to render styled. A missing script
  // only costs the Try again button, so failures don't stop the install.
  await Promise.allSettled(staticAssetsIn(html).map((url) => cacheIfMissing(CACHE.static, url)));
  const shell = await caches.open(CACHE.shell);
  await shell.put(OFFLINE_URL, response);
}

const OFFLINE_PAGE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

// The stored /offline page only refreshes on install, but its CSS and JS
// live in the static cache, which drops its oldest entries. Re-fetch the
// page and its assets when any of them has gone, or once a day so it
// follows new deploys. Runs whenever a page reports what it loaded.
async function ensureOfflinePage() {
  const cached = await caches.match(OFFLINE_URL, { cacheName: CACHE.shell });
  if (cached) {
    const age = Date.now() - Date.parse(cached.headers.get("date") || "");
    if (age < OFFLINE_PAGE_MAX_AGE_MS) {
      const staticCache = await caches.open(CACHE.static);
      const assets = staticAssetsIn(await cached.clone().text());
      const present = await Promise.all(assets.map((url) => staticCache.match(url)));
      if (present.every(Boolean)) return;
    }
  }
  await precacheOfflinePage();
}

async function cacheIfMissing(cacheName, url) {
  const cache = await caches.open(cacheName);
  if (await cache.match(url)) return;
  const response = await fetch(url);
  if (isStorable(response)) await store(cacheName, url, response);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      await precacheOfflinePage();
      const shell = await caches.open(CACHE.shell);
      await Promise.allSettled(
        SHELL_ASSETS.map((url) => shell.add(new Request(url, { cache: "reload" }))),
      );
      // Take over from the previous worker straight away. Pages are fetched
      // network first, so an open tab keeps working against the new caches.
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keep = new Set(Object.values(CACHE));
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith("soothe-") && !keep.has(name))
          .map((name) => caches.delete(name)),
      );
      // Lowered limits take effect now rather than after the next 20 puts.
      await Promise.all(Object.keys(LIMIT).map((name) => trim(name, LIMIT[name]).catch(() => {})));
      await self.clients.claim();
      // Pages loaded before this worker controlled them fetched their
      // scripts and map data without it. Ask them for the list (see
      // reportLoadedResources in src/features/pwa/service-worker.tsx).
      const windows = await self.clients.matchAll({ type: "window" });
      for (const client of windows) client.postMessage({ type: "soothe:report-resources" });
    })(),
  );
});

// A page tells the worker what it has already loaded, so it can be stored
// for offline. Each URL goes through routeRequest like a real request, so
// nothing is stored here that a fetch wouldn't store.
self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "soothe:cache-resources") return;
  const urls = Array.isArray(data.urls) ? data.urls.slice(0, 400) : [];
  const pagePath = typeof data.page === "string" ? data.page : null;
  event.waitUntil(cacheReported(pagePath, urls));
});

async function cacheReported(pagePath, urls) {
  await ensureOfflinePage().catch(() => {});
  if (pagePath && PAGES.has(pagePath)) {
    const key = self.location.origin + pagePath;
    const cached = await caches.match(key, { cacheName: CACHE.pages });
    if (!cached) {
      const response = await fetch(key, { credentials: "same-origin" }).catch(() => null);
      if (response && isStorable(response) && !response.redirected && isHtml(response)) {
        await store(CACHE.pages, key, response);
      }
    }
  }
  for (const raw of urls) {
    let request;
    try {
      request = new Request(new URL(raw, self.location.origin).href);
    } catch {
      continue;
    }
    const route = routeRequest(request);
    if (!route || !route.cache || route.strategy === "page") continue;
    await cacheIfMissing(route.cache, request.url).catch(() => {});
  }
}
