# Architecture

Status: not yet designed in detail. This is a placeholder to be filled in as the team
makes decisions — record them here and as ADRs under [decisions/](../decisions/).

## Known constraints (from the project proposal)

- Frontend: interactive 2D map (GeoJSON building footprints + MPrint interior layouts),
  faceted filtering, WCAG-compliant display controls, real-time detail modals,
  crowdsourced pin submission.
- Needs a data layer for: study spaces, environmental attributes (noise, lighting,
  amenities), community ratings, and crowdsourced submissions requiring
  authentication.
- Needs a live integration with the Waitz IoT occupancy API for real-time crowd
  density (see [Integrations](integrations.md)).

## Current stack

- Next.js (App Router) + TypeScript + Tailwind CSS — see
  [ADR 0002](../decisions/0002-nextjs-typescript-tailwind-vercel.md).
- Supabase (Postgres + Auth + Realtime + Storage), accessed via `supabase-js` — see
  [ADR 0003](../decisions/0003-supabase-as-backend.md). No separate backend service:
  the Next.js app talks to Supabase directly. Any server-side glue that shouldn't run
  in the browser (e.g. calling the Waitz API with a secret key) lives in Next.js route
  handlers/server components, deployed as Vercel serverless functions — not a
  standalone backend.
- Hosting/deploy: Vercel.

## Campus map

`src/features/map/` holds the map. `<CampusMap>` is the MapLibre base map (OpenFreeMap or
MapTiler, swapped whole when the theme changes); `<MapExplorer>`, its child on `/map`,
adds what we draw on it:

- **Campus detail:** U-M Facilities & Operations' basemap from `public/campus-map/`
  (lawns, sidewalks, buildings, water, trees), in FO's colors, recolored for dark mode.
  Each file is fetched only once the map zooms in far enough to show it (zoom 14 at the
  earliest), so the first view loads none of the 29 MB.
- **Accessible entrances** (zoom 16+, filled for automatic doors) from
  `building_entrances`, and **curb ramps** (zoom 17+) from FO.
- **Buildings:** clicking a footprint outlines it, zooms to it (at least zoom 17) and
  shows its accessible-entrance count.
- **Study spaces:** a pin per building with listed spaces (spaces have no coordinates of
  their own yet), opening their `SpaceChip`s.
- A **layers panel** to turn each of these off.

Layers go into named bands so they stack the same way whatever mounts first
(`slots.tsx`): campus detail, then floor plans, then the basemap's labels, then
overlays (entrances, ramps, the selected outline). Pins are DOM markers above all of
them. Add a layer with `beforeId={SLOTS.<band>}`, as a react-map-gl child, never with
`map.addLayer`, which a theme change would wipe.

**Floor plans plug in at `layers/floor-plans.tsx`.** `<FloorPlanLayers>` already
receives the selected building and sits in the `floorPlans` band, under the labels.
It draws nothing yet; once `floor_plans.corners` is filled, it renders each plan
from the `floor-plans` bucket as an image source at those corners, from
`FLOOR_PLAN_MIN_ZOOM` (17, where selecting a building lands) up.

## Installable app and offline

The site is an installable web app (PWA). The pieces:

- **Manifest:** `src/app/manifest.ts`, served at `/manifest.webmanifest`. It opens on
  `/map` (the landing page is for first-time visitors), in its own window
  (`standalone`), in the light `--background` color. `layout.tsx` adds the
  `theme-color` meta tags for light and dark, the Apple touch icon and the iOS
  web-app title.
- **Icons:** `public/icons/` (192, 512, maskable 512) and `public/apple-touch-icon.png`
  (180), drawn from the logo mark in `src/components/logo.tsx` by
  `node scripts/pwa/icons.mjs`. Rerun it when the logo changes and commit the PNGs.
- **Service worker:** `public/sw.js`, hand-written, no library. It is registered by
  `ServiceWorkerRegistration` (`src/features/pwa/service-worker.tsx`, rendered by the
  site header) in production builds only; under `next dev` it unregisters any worker
  left over from a local `npm start` and deletes its caches. `next.config.ts` serves
  `/sw.js` with `Cache-Control: no-cache`, and it is registered with
  `updateViaCache: "none"`, so any edit to it reaches browsers on their next page
  load.
- **Install button:** Preferences has an "Install the app" section
  (`src/features/pwa/install-app-section.tsx`). Chrome and Edge get a button that
  opens the browser's install dialog; iPhone and iPad get "Share, then Add to Home
  Screen"; Safari on a Mac gets "File, then Add to Dock". Other browsers, and the
  installed app itself, see nothing. Chrome's automatic install banner is
  suppressed, so nothing pops up uninvited.

### Caching rules

| Request | Strategy | Cache (entry cap) |
|---|---|---|
| `/_next/static/*` (hashed JS, CSS, fonts) | cache first | `soothe-static` (400) |
| Page loads of `/`, `/map`, `/help`, `/privacy`, `/terms`, `/settings`, `/offline` | network first; the copy is kept, keyed without the query | `soothe-pages` (20) |
| Other page loads, including `/login` and `/admin/*` | network; the `/offline` page if that fails; never stored | none |
| `/campus-map/*`, `/floor-plans/*` (GeoJSON in `public/`) | network first, copy kept for offline | `soothe-map-data` (80) |
| `api.maptiler.com`, `tiles.openfreemap.org` (styles, tiles, glyphs, sprites) | network first, copy kept for offline | `soothe-tiles` (800) |
| Manifest, icons, favicon | stale while revalidate | `soothe-shell` (30) |
| Everything else | not handled: the browser fetches it as if there were no worker | none |

"Everything else" includes, on purpose: anything that isn't a GET (sign-out, check-ins,
Server Actions); `/auth/*` (the OAuth callback must reach the server exactly once);
`/api/*`; Next's RSC requests; and every other origin, which means **all Supabase
traffic** (REST, RPC, auth, storage). Nothing that depends on who is signed in is
stored. The cached pages are prerendered and identical for everyone; the account
menu and anything personal are drawn in the browser. A page that starts rendering
per-user HTML on the server must come off the `PAGES` list in `sw.js`.

Network first means an online visitor always gets the current deploy; the stored copy
is only used when the network fails. Because spaces, busyness and check-ins come
from Supabase, offline the map shows the basemap, campus detail and floor plans the
person has already viewed, but no study-space list.

Install stores `/offline` and every `/_next/static` file it references, plus the icons
and manifest. Pages loaded before the worker took control send it the list of what
they already fetched (`soothe:cache-resources`), so the map someone opens on their
first visit is already available offline.

Cache names carry a version: `VERSION` for the build-dependent caches (shell, static,
pages) and `DATA_VERSION` for the map caches. Bump one in `sw.js` when its caches
must be thrown away (a new layout, or a rule that stored something it shouldn't
have); the new worker calls `skipWaiting()` and `clients.claim()`, and on activate
deletes every `soothe-*` cache it doesn't use. Old build assets in `soothe-static`
are dropped oldest-first by the entry cap.

The stored `/offline` page is checked whenever a page reports what it loaded: if any of
its CSS or JS has dropped out of `soothe-static`, or the copy is over a day old, the
page and its assets are fetched again.

### Turning the worker off in an emergency

If the worker misbehaves in production (a stale build that won't go away, a broken
page served from cache), there are two switches. Try the first one first.

1. **Kill switch, about two minutes:** in Vercel → Settings → Environment Variables,
   set `NEXT_PUBLIC_DISABLE_SW` to `1` for Production, then redeploy (Deployments →
   latest → Redeploy). It is read at build time, so a redeploy is required. Every
   browser that then loads any page, online, unregisters the worker and deletes all
   `soothe-*` caches. Page loads are network first, so the new build reaches people
   on their next load. That page is still served through the old worker, which may
   put a few files back while it finishes; from the load after, nothing is
   intercepted and the caches stay empty (checked in headless Chrome). Remove the
   variable and redeploy to turn the worker back on.
2. **Self-destructing worker**, if the kill switch isn't enough (say the worker
   itself is broken in a way that keeps the new page code from loading): replace
   the whole of `public/sw.js` with the snippet below, keep `NEXT_PUBLIC_DISABLE_SW=1`
   set, commit and deploy. Browsers check `/sw.js` on every page load, bypassing all
   caches, so they install this version, which has no fetch handler (everything
   goes straight to the network), deletes the caches and unregisters itself. Keep
   the kill switch on while this file is deployed, or every page load would install
   and remove it again. To restore, put the real `sw.js` back, then remove the
   variable and redeploy.

```js
// Emergency: remove the Soothe Spaces service worker everywhere.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name.startsWith("soothe-")).map((name) => caches.delete(name)));
      await self.registration.unregister();
    })(),
  );
});
```

   Open tabs keep running the page they have; the next load comes from the network.

To test: `npm run build && npm start`, open `/map`, reload once, then DevTools →
Network → Offline and reload. DevTools → Application → Service workers shows the
worker; "Cache storage" shows the caches. Next's `experimental.useOffline` is not
used.

## Open questions

- ~~Map rendering library~~: decided, MapLibre GL + react-map-gl + OpenStreetMap
  ([ADR 0006](../decisions/0006-maplibre-react-map-gl-osm.md)).
- Whether the Waitz occupancy API is called directly from the client, proxied through
  a Next.js route handler, or synced into Supabase on a schedule — TBD (see
  [Integrations](integrations.md)).
- How much MPrint interior data to digitize: a validated OCR + flood-fill prototype
  can auto-extract clickable per-room zones (see
  [MPrint Room Extraction](mprint-extraction.md)), which changes the tradeoff from
  "cheap raster image vs. expensive full manual digitization" to "how much automation
  hardening (OCR validation, per-building tuning) is worth doing" — still TBD, but the
  fully-manual-or-nothing framing is outdated.
- Whether MPrint images are hot-linked from `mprint.umich.edu` at request time or
  mirrored into Supabase Storage/the repo — TBD.
- **Map↔floor transition design — decided: geographically-anchored overlay.** The
  product intent is a seamless drill-down: zoom into a building on the outdoor map,
  and — if the user wants that fine-grained view — it opens onto the floor plan with
  individual clickable rooms, each carrying its own reviews/photos. Implemented as a
  real anchored overlay (the floor-plan image placed at the building's map
  coordinates), not a panel/modal, using the per-floor alignment produced by
  [ADR 0005](../decisions/0005-manual-floor-plan-alignment-tool.md)'s manual alignment
  tool. Room-level click targets stay in the floor plan image's own pixel space either
  way (see [MPrint Room Extraction](mprint-extraction.md)) — the alignment only
  affects where the image itself sits on the map, not how rooms within it are clicked.
- **3D building massing (optional, cheap upgrade).** Google's photorealistic 3D
  building tiles can't be reused here — proprietary, and their terms only license
  display through Google's own renderer, not extraction into a different map stack
  (MapLibre). A flat 2D footprint polygon is fine as the baseline. A free middle
  ground if wanted later: every building record already has a `floors` count, so
  `floors × ~3.5m` extruded via MapLibre's built-in `fill-extrusion` layer gives basic
  2.5D block massing with no new data sourcing — not photorealistic, but a real step
  up from flat, for free.
- **GPS cannot detect floor or room, and shouldn't be relied on to try.** Horizontal
  GPS accuracy is ~5–10m outdoors in good conditions, often 15–20m+ near dense campus
  buildings; vertical/altitude accuracy is 2–3x worse than horizontal (commonly
  10–20m+ of error) — far bigger than a single floor's ~3–4m height, so GPS altitude
  cannot distinguish floors on typical phone hardware, ever, not just with more
  engineering effort. Indoors, GPS is usually degraded or absent, falling back to
  WiFi/cell positioning (tens of meters of error). This is why even Google's own
  indoor maps for airports/malls require manual floor selection rather than detecting
  it — the same pattern applies here: GPS is good for "which building are you near,"
  floor/room selection should be a manual tap. A phone's barometric altimeter can
  suggest a *relative* floor change (pressure delta from a calibrated ground-floor
  baseline) as a possible future enhancement, but it drifts with weather and isn't a
  v1 requirement.
