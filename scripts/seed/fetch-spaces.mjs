// Snapshots the official U-M pages that list study spaces outside the Library
// into scripts/seed/raw/spaces/, with raw/spaces/SOURCES.md saying where and
// when. build.mjs turns the ones listed in overrides.json "officialSpaces"
// into public.spaces rows. Separate from fetch.mjs, so refreshing these pages
// doesn't refresh (and shift) every other snapshot, and so the Seed snapshot
// workflow, which runs fetch.mjs, isn't triggered by changes here.
//
//   node scripts/seed/fetch-spaces.mjs
//
// Sources (see docs/technical/data-sources.md § 14):
// - ITS Campus Computing Sites (its.umich.edu): each site's page gives its
//   room, weekly hours, access, computers, features and a noise level.
// - University Unions (uunions.umich.edu): the Spaces & Places page describes
//   named lounges in the Michigan Union, Michigan League and Pierpont Commons;
//   each building's page lists its weekly hours.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const RAW = join(dirname(fileURLToPath(import.meta.url)), "raw", "spaces");
const UA = "soothespaces-seed/1.0 (+https://github.com/soothespaces/website)";
const PAUSE_MS = 1000;

const pause = () => new Promise((resolve) => setTimeout(resolve, PAUSE_MS));

async function getText(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": UA } });
      const body = await res.text();
      if (res.ok) return body;
      if (res.status < 500 || attempt === 3) throw new Error(`${url}: HTTP ${res.status}`);
    } catch (error) {
      if (attempt === 3) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
  }
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " ", "#160": " " };
const text = (html) =>
  html
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp|#160);/g, (_, e) => ENTITIES[e])
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");

const field = (html, name) => {
  const m = html.match(new RegExp(`<div class="[^"]*field--name-${name}[^"]*"[^>]*>([\\s\\S]*?)</div>`));
  return m ? text(m[1]) || null : null;
};
const listAfter = (html, heading) => {
  const at = html.indexOf(`<h2>${heading}</h2>`);
  if (at < 0) return [];
  // Only the list under this heading, not the next section's.
  const section = html.slice(at + heading.length + 9).split("<h2>")[0];
  const ul = section.match(/<ul[^>]*>([\s\S]*?)<\/ul>/);
  return ul ? [...ul[1].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => text(m[1])) : [];
};

// ---------------------------------------------------------------- ITS sites

const ITS_LIST = "https://its.umich.edu/computing/computers-software/campus-computing-sites/computer-labs-map";

const listHtml = await getText(ITS_LIST);
const listUl = listHtml.match(/<ul id="list"[\s\S]*?<\/ul>/)?.[0] ?? "";
const listed = [...listUl.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((m) => {
  const lines = m[1].split(/<br\s*\/?>/).map(text);
  return {
    node: Number(m[1].match(/sites\.its\.umich\.edu\/node\/(\d+)/)?.[1]),
    name: lines[0],
    print_only: lines.includes("Print Only"),
    location: lines.find((line) => line !== lines[0] && line !== "Print Only") ?? null,
  };
});
if (listed.length < 50 || listed.some((site) => !site.node)) {
  throw new Error(`ITS list page changed shape: ${listed.length} sites`);
}

const sites = [];
for (const site of listed) {
  if (site.print_only) {
    sites.push({ ...site, url: null });
    continue;
  }
  await pause();
  const url = `https://its.umich.edu/sites/node/${site.node}`;
  const html = await getText(url);
  const article = html.match(/<article class="node computing-site[\s\S]*?<\/article>/)?.[0];
  if (!article) throw new Error(`${url}: no computing-site article`);
  const hours = [...article.matchAll(/office-hours__item-label">([^<]*)<\/span><span class="office-hours__item-slots">([^<]*)</g)].map(
    (m) => ({ days: text(m[1]).replace(/:$/, ""), slots: text(m[2]) }),
  );
  const notes = [...(article.match(/field--name-description[\s\S]*?<h2>/)?.[0] ?? "").matchAll(/<div class="alert[^"]*">([\s\S]*?)<\/div>/g)].map(
    (m) => text(m[1]),
  );
  sites.push({
    ...site,
    url,
    title: text(html.match(/<h1[\s\S]*?<\/h1>/)?.[0] ?? "") || null,
    campus: text(article.match(/field-campus">\s*<div><em>([\s\S]*?)<\/em>/)?.[1] ?? "") || null,
    street_address: field(article, "field-street-address"),
    room: field(article, "field-room"),
    notes,
    hours,
    access: field(article, "field-has-access-restrictions"),
    computers: listAfter(article, "Computers"),
    features: listAfter(article, "Features"),
    noise_level: field(article, "field-noise-level"),
  });
  console.log(`ITS ${site.node}: ${site.name}`);
}

// ---------------------------------------------------------------- University Unions

const UNIONS = "https://uunions.umich.edu";
const pages = {};
for (const path of ["spaces-places", "union", "league", "pierpont"]) {
  await pause();
  const url = `${UNIONS}/${path}/`;
  const html = await getText(url);
  const content = html.match(/<section class="wysiwug">[\s\S]*?<\/section>\s*<\/div>|<main[\s\S]*?<\/main>/)?.[0] ?? html;
  // Headings and paragraphs in page order, so build.mjs can pick a named
  // space and the text under it.
  const blocks = [...content.matchAll(/<(h[1-4]|p)[^>]*>([\s\S]*?)<\/\1>/g)]
    .map((m) => ({ tag: m[1], text: text(m[2]) }))
    .filter((block) => block.text);
  const hours = [...(html.match(/<ul class="hours-list">([\s\S]*?)<\/ul>/)?.[1] ?? "").matchAll(
    /<span class="day">([^<]*)<\/span><span class="hours-open">([^<]*)<\/span><span class="hours-close">([^<]*)<\/span>/g,
  )].map((m) => ({ day: text(m[1]), opens: text(m[2]), closes: text(m[3]) }));
  pages[path] = { url, blocks, hours };
  console.log(`Unions ${path}: ${blocks.length} blocks, ${hours.length} hours rows`);
}

// ---------------------------------------------------------------- write

const fetchedAt = new Date().toISOString();
await mkdir(RAW, { recursive: true });
await writeFile(
  join(RAW, "its-computing-sites.json"),
  JSON.stringify({ fetched_at: fetchedAt, list_url: ITS_LIST, sites }, null, 2) + "\n",
);
await writeFile(join(RAW, "uunions.json"), JSON.stringify({ fetched_at: fetchedAt, pages }, null, 2) + "\n");
await writeFile(
  join(RAW, "SOURCES.md"),
  [
    "# Study-space sources outside the Library",
    "",
    `Fetched ${fetchedAt} by \`node scripts/seed/fetch-spaces.mjs\`. Don't edit these files by hand;`,
    "re-run the script to refresh them.",
    "",
    "| File | URL | What |",
    "|---|---|---|",
    `| \`its-computing-sites.json\` | ${ITS_LIST} and https://its.umich.edu/sites/node/{id} | ITS Campus Computing Sites: ${sites.length} sites from the list page; for the ${sites.filter((s) => s.url).length} that aren't print-only, the site page's room, notes, weekly hours, access, computers, features and noise level |`,
    `| \`uunions.json\` | ${UNIONS}/{spaces-places,union,league,pierpont}/ | University Unions: headings and paragraphs of the Spaces & Places page and the three building pages, and each building's weekly hours |`,
    "",
  ].join("\n"),
);
console.log(`Wrote ${RAW}`);
