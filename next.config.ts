import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        // The offline service worker (public/sw.js). Browsers check it for
        // updates on every page load; never let a cache answer that check.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  experimental: {
    serverActions: {
      // /admin/photos uploads photos through a Server Action. The browser
      // shrinks them to under 3.8 MB first (src/features/admin-photos);
      // Vercel caps request bodies at 4.5 MB.
      bodySizeLimit: "4mb",
    },
  },
};

export default nextConfig;
