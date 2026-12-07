import type { MetadataRoute } from "next";

// The installable app (docs/technical/architecture.md, "Installable app and
// offline"). Served at /manifest.webmanifest; Next links it from every page.
// Icons come from scripts/pwa/icons.mjs.
//
// It opens on the map: the landing page is for first-time visitors, and
// anyone who installs the app already knows what it is.
//
// The colors are --background in light mode (src/app/tokens.css). A manifest
// has one color, so dark mode's title bar comes from the theme-color meta
// tags in layout.tsx instead.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Soothe Spaces",
    short_name: "Soothe Spaces",
    description: "Find quiet, accessible study spaces on campus.",
    lang: "en",
    start_url: "/map",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    categories: ["education", "navigation"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    screenshots: [
      {
        src: "/hero-map.webp",
        sizes: "1200x900",
        type: "image/webp",
        form_factor: "wide",
        label: "The campus map with Shapiro Library open on floor 3",
      },
    ],
    shortcuts: [
      { name: "Your spots", url: "/map?panel=my-spots" },
      { name: "Preferences", url: "/settings" },
    ],
  };
}
