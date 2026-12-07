import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

// Runs public/sw.js in a sandbox (it only registers listeners at load) and
// checks routeRequest, the function that decides what may be cached.
const ORIGIN = "https://soothespaces.vercel.app";
const source = readFileSync(new URL("../../../public/sw.js", import.meta.url), "utf8");
const sandbox: Record<string, unknown> = {
  self: { location: new URL(ORIGIN), addEventListener() {} },
  URL,
  Request,
  Response,
  Map,
  Set,
  console,
};
vm.runInNewContext(source, sandbox);

type Route = { strategy: string; cache: string | null } | null;
const routeRequest = sandbox.routeRequest as (request: Request | FakeRequest) => Route;
const staticAssetsIn = sandbox.staticAssetsIn as (html: string) => string[];

// Request can't be built with mode "navigate", so navigations are faked.
type FakeRequest = { url: string; method: string; mode: string; headers: Headers };
function request(path: string, init: { method?: string; mode?: string; headers?: Record<string, string> } = {}) {
  return {
    url: new URL(path, ORIGIN).href,
    method: init.method ?? "GET",
    mode: init.mode ?? "cors",
    headers: new Headers(init.headers),
  } satisfies FakeRequest;
}
const navigate = (path: string) => request(path, { mode: "navigate" });
const route = (r: FakeRequest) => {
  const result = routeRequest(r);
  return result && { strategy: result.strategy, cache: result.cache?.replace(/-v\d+$/, "") ?? null };
};

test("auth and API requests are left to the network", () => {
  for (const path of [
    "/auth/callback?code=abc",
    "/auth/login",
    "/auth/signout",
    "/api/rooms/availability?buildingSlug=shapiro",
    "/sw.js",
  ]) {
    assert.equal(route(navigate(path)), null, `navigate ${path}`);
    assert.equal(route(request(path)), null, `fetch ${path}`);
  }
});

test("sign-in and admin pages are never stored; a failed load gets /offline", () => {
  for (const path of ["/login", "/login?next=/map", "/admin", "/admin/spaces/shapiro", "/admins-only"]) {
    assert.deepEqual(route(navigate(path)), { strategy: "page", cache: null }, `navigate ${path}`);
    assert.equal(route(request(path)), null, `fetch ${path}`);
  }
  assert.equal(route(request("/admin/floors/sheets/shapiro-3")), null);
});

test("only GET requests are handled", () => {
  assert.equal(route(request("/auth/signout", { method: "POST", mode: "navigate" })), null);
  assert.equal(route(request("/map", { method: "POST", mode: "navigate" })), null);
  assert.equal(route(request("/_next/static/chunks/a.js", { method: "HEAD" })), null);
});

test("Supabase and other origins are never handled", () => {
  for (const url of [
    "https://abc.supabase.co/rest/v1/spaces?select=*",
    "https://abc.supabase.co/auth/v1/token?grant_type=refresh_token",
    "https://abc.supabase.co/rest/v1/rpc/check_in_overview",
    "https://abc.supabase.co/storage/v1/object/public/photos/a.jpg",
    "https://accounts.google.com/o/oauth2/v2/auth",
    "http://api.maptiler.com/tiles/v3/14/1/2.pbf",
  ]) {
    assert.equal(route(request(url)), null, url);
  }
});

test("Next flight (RSC) requests are left to the network", () => {
  assert.equal(route(request("/map?_rsc=abc")), null);
  assert.equal(route(request("/map", { headers: { RSC: "1" } })), null);
});

test("hashed build assets are cache first", () => {
  assert.deepEqual(route(request("/_next/static/chunks/0abc.js")), { strategy: "cache-first", cache: "soothe-static" });
  assert.deepEqual(route(request("/_next/static/media/inter.woff2")), { strategy: "cache-first", cache: "soothe-static" });
});

test("public pages are kept for offline; other pages only fall back to /offline", () => {
  for (const path of ["/", "/map", "/map?panel=hours&b=shapiro", "/help", "/settings", "/offline"]) {
    assert.deepEqual(route(navigate(path)), { strategy: "page", cache: "soothe-pages" }, path);
  }
  for (const path of ["/styleguide", "/no-such-page"]) {
    assert.deepEqual(route(navigate(path)), { strategy: "page", cache: null }, path);
  }
});

test("map data is network first with an offline copy", () => {
  assert.deepEqual(route(request("/floor-plans/mason-hall/1.geojson")), { strategy: "network-first", cache: "soothe-map-data" });
  assert.deepEqual(route(request("/campus-map/9-buildings.geojson")), { strategy: "network-first", cache: "soothe-map-data" });
  for (const url of [
    "https://api.maptiler.com/maps/dataviz-v4/style.json?key=k",
    "https://api.maptiler.com/tiles/v3/14/4400/6050.pbf?key=k",
    "https://tiles.openfreemap.org/styles/positron",
    "https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf",
  ]) {
    assert.deepEqual(route(request(url)), { strategy: "network-first", cache: "soothe-tiles" }, url);
  }
});

test("range requests and unknown same-origin files are left alone", () => {
  assert.equal(route(request("/floor-plans/mason-hall/1.geojson", { headers: { Range: "bytes=0-10" } })), null);
  assert.equal(route(request("/hero-map.webp")), null);
  assert.equal(route(request("/_next/image?url=%2Fhero-map.webp&w=1200&q=75")), null);
});

test("the offline page's build assets are found in its HTML", () => {
  const html = `<link rel="stylesheet" href="/_next/static/chunks/a.css"/><script src="/_next/static/chunks/b.js?dpl=x&amp;y=1" async></script>
<script>self.__next_f.push([1,"0:[\\"/_next/static/chunks/c.js\\"]"])</script><link rel="preload" href="/_next/static/media/f.woff2"/>`;
  // Spread: the array comes from the sandbox realm.
  assert.deepEqual([...staticAssetsIn(html)], [
    "/_next/static/chunks/a.css",
    "/_next/static/chunks/b.js?dpl=x&y=1",
    "/_next/static/chunks/c.js",
    "/_next/static/media/f.woff2",
  ]);
});
