// Smoke test: the key pages answer with the right status and their own text.
//
//   npm run smoke                                  # starts `next start` on the last build
//   BASE_URL=https://soothespaces.vercel.app npm run smoke   # checks a deployed site
//
// Zero dependencies: node:test and fetch. It only checks what the server
// renders without data (titles, headings, the map container), so it passes
// whether Supabase is reachable, empty or a placeholder. It never signs in
// and never writes anything.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../..", import.meta.url));
let base = process.env.BASE_URL?.replace(/\/+$/, "");
let server = null;
let serverLog = "";

before(async () => {
  if (base) return;
  const port = Number(process.env.PORT) || (await freePort());
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: root,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (chunk) => (serverLog += chunk));
  server.stderr.on("data", (chunk) => (serverLog += chunk));
  await waitForServer(base, server);
});

after(() => {
  server?.kill();
});

// [path, status, text the page must contain]
const PAGES = [
  ["/", 200, ["<title>Soothe Spaces</title>", "Find a study space that feels right."]],
  ["/map", 200, ["<title>Map · Soothe Spaces</title>", "Campus map"]],
  ["/login", 200, ["<title>Sign in · Soothe Spaces</title>", ">Sign in<"]],
  ["/help", 200, ["<title>Help · Soothe Spaces</title>", "Questions and answers"]],
  ["/privacy", 200, ["<title>Privacy policy · Soothe Spaces</title>", "Privacy policy"]],
  ["/terms", 200, ["<title>Terms of service · Soothe Spaces</title>", "Terms of service"]],
  ["/settings", 200, ["<title>Account preferences · Soothe Spaces</title>", "Account preferences"]],
  ["/this-page-does-not-exist-smoke", 404, ["<title>Page not found · Soothe Spaces</title>", "Page not found"]],
];

for (const [path, status, texts] of PAGES) {
  test(`${path} answers ${status}`, async () => {
    const { response, html } = await get(path);
    assert.equal(response.status, status, `${path}: expected ${status}, got ${response.status}`);
    assert.match(response.headers.get("content-type") ?? "", /text\/html/);
    for (const text of texts) {
      assert.ok(html.includes(text), `${path}: expected the page to contain ${JSON.stringify(text)}`);
    }
    // The root error boundary (src/app/error.tsx) never renders on the server
    // for a healthy page.
    assert.ok(!html.includes("Something went wrong"), `${path}: rendered the error page`);
  });
}

test("/map renders the map container and its loading state", async () => {
  const { html } = await get("/map");
  // The map column the MapLibre canvas mounts into (src/features/map/map-layout.tsx).
  assert.match(html, /data-map-column=""/);
  // MapLibre only renders in the browser; the server sends its placeholder.
  assert.ok(html.includes("Loading map"), "expected the map's loading placeholder");
});

test("/robots.txt answers", async () => {
  const { response, html } = await get("/robots.txt");
  assert.equal(response.status, 200);
  assert.match(html, /User-Agent/i);
});

async function get(path) {
  const response = await fetch(base + path, {
    redirect: "follow",
    headers: { accept: "text/html" },
    signal: AbortSignal.timeout(30_000),
  });
  const html = await response.text();
  return { response, html };
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.unref();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

async function waitForServer(url, child) {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`next start exited with ${child.exitCode}. Run \`npm run build\` first.\n${serverLog}`);
    }
    try {
      await fetch(url, { signal: AbortSignal.timeout(2_000) });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error(`next start did not answer within 60s.\n${serverLog}`);
}
