// Checks every seeded space_locations row against the floor plans the map
// draws. A row on a floor with a GeoJSON in public/floor-plans/index.json
// must name a numbered room polygon on it; exits 1 if one doesn't, so a room
// that would never color shows up here instead of on the map. Rows on floors
// with no plan yet (LibCal rooms in buildings MPrint hasn't drawn) are listed
// but don't fail: they color once that floor is added.
//
//   node scripts/seed/check-locations.mjs
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const seed = await readFile(join(ROOT, "supabase", "seed.sql"), "utf8");
const section = (name) => seed.split(`-- @section ${name}\n`)[1]?.split("\n-- @section ")[0] ?? "";

// spaces rows start "  ('slug', 'building-slug', ..."; locations rows are
// "  ('slug', 2::smallint, '2340')".
const buildingOf = new Map(
  [...section("spaces").matchAll(/^ {2}\('([^']+)', '([^']+)',/gm)].map((m) => [m[1], m[2]]),
);
const locations = [...section("space_locations").matchAll(/^ {2}\('([^']+)', (-?\d+)::smallint, '([^']+)'\)/gm)].map(
  (m) => ({ space: m[1], floor: Number(m[2]), room: m[3] }),
);

const index = JSON.parse(await readFile(join(ROOT, "public", "floor-plans", "index.json"), "utf8")).floors;
const plans = new Map();
const roomsOn = async (building, floor) => {
  const key = `${building}/${floor}`;
  if (!plans.has(key)) {
    const entry = index.find((f) => f.building === building && f.floor === floor && f.geojson);
    if (!entry) plans.set(key, null);
    else {
      const plan = JSON.parse(await readFile(join(ROOT, "public", entry.geojson), "utf8"));
      const numbers = new Set(
        plan.features
          .filter((f) => f.properties.layer === "room" && f.properties.roomNumber)
          .map((f) => normalize(f.properties.roomNumber)),
      );
      plans.set(key, numbers);
    }
  }
  return plans.get(key);
};
// The map's own match (src/features/map/layers/room-match.ts): digits and letters, upper case.
const normalize = (value) => String(value).trim().toUpperCase().replace(/[^A-Z0-9]/g, "");

const misses = [];
const waiting = [];
const placed = new Map();
for (const l of locations) {
  const building = buildingOf.get(l.space);
  const rooms = building ? await roomsOn(building, l.floor) : null;
  const ok = rooms?.has(normalize(l.room)) ?? false;
  const where = `${l.space} floor ${l.floor} room ${l.room}`;
  if (!ok && building && !rooms) waiting.push(`${where}: no floor plan for ${building} floor ${l.floor}`);
  else if (!ok) misses.push(`${where}: ${building ? "no such room on the plan" : "space not in seed"}`);
  const counts = placed.get(building) ?? { spaces: new Set(), rows: 0, ok: 0 };
  counts.spaces.add(l.space);
  counts.rows += 1;
  counts.ok += ok ? 1 : 0;
  placed.set(building, counts);
}

for (const [building, c] of [...placed].sort()) {
  console.log(`${building}: ${c.spaces.size} spaces, ${c.ok}/${c.rows} rooms on the plan`);
}
console.log(
  `${locations.length} rows: ${locations.length - misses.length - waiting.length} match a room on the floor plans, ` +
    `${waiting.length} wait for a floor plan, ${misses.length} miss`,
);
if (waiting.length) {
  console.log("Waiting for a floor plan:");
  for (const w of waiting) console.log(`  ${w}`);
}
if (misses.length) {
  console.log("Not on a floor plan:");
  for (const m of misses) console.log(`  ${m}`);
  process.exitCode = 1;
}
