"use client";

import { useEffect } from "react";
// Imported for its side effect: it starts listening for Chrome's install
// event on every page (see install-state.ts).
import "./install-state";

// Registers public/sw.js, which keeps the map usable offline
// (docs/technical/architecture.md, "Installable app and offline").
//
// Production only. `next dev` serves scripts that change under the same URL,
// which a cache-first worker would pin, so in development any worker left
// over from a local `npm start` is removed along with its caches.
//
// Kill switch: build with NEXT_PUBLIC_DISABLE_SW=1 (set it in Vercel and
// redeploy) and every browser that loads a page unregisters the worker and
// deletes its caches, the same as in development.
const DISABLED = /^(1|true|yes)$/i.test(process.env.NEXT_PUBLIC_DISABLE_SW ?? "");

export function ServiceWorkerRegistration() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;

    if (process.env.NODE_ENV !== "production" || DISABLED) {
      void removeServiceWorker();
      return;
    }

    const container = navigator.serviceWorker;
    const reported = new Set<string>();

    // A worker that just took over asks for what the page loaded without it.
    function onMessage(event: MessageEvent) {
      const worker = event.source;
      if (event.data?.type === "soothe:report-resources" && worker instanceof ServiceWorker) {
        // A new worker has new caches: send everything again.
        reported.clear();
        reportLoadedResources(worker, reported);
      }
    }
    // Map tiles and floor plans keep loading as people pan; hand them over
    // whenever the page is hidden too, in case the worker missed them.
    function onHidden() {
      if (document.visibilityState === "hidden" && container.controller) {
        reportLoadedResources(container.controller, reported);
      }
    }

    container.addEventListener("message", onMessage);
    container.startMessages();
    document.addEventListener("visibilitychange", onHidden);

    let cancelled = false;
    // Wait for the page to finish loading so the worker's own downloads
    // don't compete with the map's.
    const register = () => {
      if (cancelled) return;
      container
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then(() => container.ready)
        .then((registration) => {
          if (!cancelled && registration.active) reportLoadedResources(registration.active, reported);
        })
        .catch((error) => console.warn("Service worker registration failed", error));
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener("load", register);
      container.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", onHidden);
    };
  }, []);

  return null;
}

// The worker decides what is worth keeping (only scripts, styles, fonts and
// map data); this just lists what the browser has fetched.
const SAME_ORIGIN_PATHS = /^\/(_next\/static|campus-map|floor-plans)\//;
const TILE_HOSTS = new Set(["api.maptiler.com", "tiles.openfreemap.org"]);

function isReportable(raw: string) {
  try {
    const url = new URL(raw);
    if (url.origin === location.origin) return SAME_ORIGIN_PATHS.test(url.pathname);
    return url.protocol === "https:" && TILE_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

function reportLoadedResources(worker: ServiceWorker, reported: Set<string>) {
  const urls: string[] = [];
  for (const entry of performance.getEntriesByType("resource")) {
    const url = entry.name;
    if (reported.has(url) || !isReportable(url)) continue;
    reported.add(url);
    urls.push(url);
  }
  worker.postMessage({ type: "soothe:cache-resources", page: location.pathname, urls });
}

async function removeServiceWorker() {
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(
    registrations
      .filter((registration) =>
        (registration.active ?? registration.waiting ?? registration.installing)?.scriptURL.endsWith("/sw.js"),
      )
      .map((registration) => registration.unregister()),
  );
  if ("caches" in window) {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith("soothe-")).map((name) => caches.delete(name)));
  }
}

// MapLibre requests many tiles; the default buffer of 250 entries fills
// quickly, and later tiles would go unreported.
if (typeof window !== "undefined" && "setResourceTimingBufferSize" in performance) {
  performance.setResourceTimingBufferSize(1000);
}
