import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { recordsOf, withWingRecords } from "./building-records.ts";
import { footprintInfo, levelsByBuilding, plansByBuilding, wingFootprints, withWingFootprints } from "./floor-plan-index.ts";
import {
  defaultLevel,
  deriveWings,
  featuresForLevel,
  levelId,
  levelLabel,
  needsWing,
  pickLevel,
  roomsOnLevel,
  wingInName,
} from "./floor-wings.ts";
import { assignRoomNoise, drawnRoomsOnly, groupByNoise, type RoomPoint } from "./layers/floor-noise-rooms.ts";
import { studyCountsByRecord } from "./layers/study-building-counts.ts";

const HATCHER = "harlan-h-hatcher-graduate-library";
const root = new URL("../../../public", import.meta.url);
const read = (path: string) => JSON.parse(readFileSync(new URL(`.${path}`, `${root.href}/`), "utf8"));

type IndexRecord = Parameters<typeof levelsByBuilding>[0][number] & { buildingName: string; footprint: string };
const index: IndexRecord[] = read("/floor-plans/index.json").floors;

// The map's index, footprints read from public/ as the browser would.
function mapIndex(records: readonly IndexRecord[] = index) {
  const plans = levelsByBuilding(records);
  const footprints = new Map(wingFootprints(plans).map((path) => [path, footprintInfo(read(path))] as const));
  return withWingFootprints(plans, footprints);
}

test("wing labels come from FO's names with the shared words dropped", () => {
  const wings = deriveWings([
    { buildingName: "Hatcher - North", footprint: "/floor-plans/footprints/hatcher-north.json" },
    { buildingName: "Hatcher- South", footprint: "/floor-plans/footprints/hatcher-south.json" },
  ]);
  assert.ok(wings);
  assert.deepEqual(
    [...wings.values()].map((wing) => [wing.code, wing.label]),
    [
      ["N", "North"],
      ["S", "South"],
    ],
  );
  // One footprint is one wing: no wing at all.
  assert.equal(deriveWings([{ buildingName: "Shapiro Library", footprint: "a.json" }, { buildingName: "Shapiro Library", footprint: "a.json" }]), null);
  // Same names fall back to the footprint files; an explicit wing wins.
  assert.deepEqual(
    [...deriveWings([{ buildingName: "Hall", footprint: "/f/hall-east.json" }, { buildingName: "Hall", footprint: "/f/hall-west.json" }])!.values()].map((w) => w.label),
    ["East", "West"],
  );
  assert.deepEqual(
    [...deriveWings([{ wing: "Annex", footprint: "a" }, { wing: "Main", footprint: "b" }])!.values()].map((w) => w.code),
    ["A", "M"],
  );
});

test("Hatcher has one plan per wing and floor, other buildings one per floor", () => {
  const plans = levelsByBuilding(index);
  const hatcher = plans.get(HATCHER)!;
  assert.deepEqual(
    hatcher.map((plan) => plan.level),
    ["N0", "N1", "N2", "N3", "N4", "N5", "S0", "S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9"],
  );
  assert.ok(hatcher.every((plan) => plan.sheets.length === 1 && plan.sheet!.startsWith(plan.wing!.code === "N" ? "glibn_" : "glibs_")));
  assert.equal(levelLabel(hatcher[2]!), "North 2");
  const shapiro = plans.get("harold-t-and-vivian-b-shapiro-library")!;
  assert.deepEqual(shapiro.map((plan) => plan.level), ["0", "1", "2", "3", "4", "5"]);
  assert.ok(shapiro.every((plan) => plan.wing === null && plan.wings.length === 0));
  assert.equal(levelLabel(shapiro[2]!), "Floor 2");
  // No other building in the index is drawn on more than one footprint.
  const multi = [...plans].filter(([, list]) => list.some((plan) => plan.wing)).map(([building]) => building);
  assert.deepEqual(multi, [HATCHER]);
  // The admin tools still see one plan per floor.
  assert.equal(plansByBuilding(index).get(HATCHER)!.length, 10);
});

test("the footprints give each wing its FO record", () => {
  const hatcher = mapIndex().get(HATCHER)!;
  assert.deepEqual(
    hatcher[0]!.wings!.map((wing) => [wing.label, wing.record, Boolean(wing.geometry)]),
    [
      ["North", "1000185", true],
      ["South", "1000181", true],
    ],
  );
  assert.equal(levelId(2, hatcher[0]!.wings![0]), "N2");
});

test("each wing's level keeps only its own sheet's features, on every Hatcher floor", () => {
  const hatcher = mapIndex().get(HATCHER)!;
  for (let floor = 0; floor <= 9; floor++) {
    const features = read(`/floor-plans/${HATCHER}/${floor}.geojson`).features as {
      properties: { layer: string; roomNumber?: string };
      geometry: { type: string; coordinates: unknown };
    }[];
    // The pipeline writes each sheet's rooms, then its ink, then its outline,
    // north sheet first.
    const sheets = hatcher.filter((plan) => plan.floor === floor).map((plan) => plan.wing!.code);
    const last = features.some((feature) => feature.properties.layer === "outline") ? "outline" : "structure";
    let sheet = 0;
    const expected = features.map((feature) => {
      const code = sheets[sheet]!;
      if (feature.properties.layer === last) sheet += 1;
      return code;
    });
    let total = 0;
    for (const plan of hatcher.filter((item) => item.floor === floor)) {
      const mine = featuresForLevel(features, plan);
      total += mine.length;
      assert.ok(mine.every((feature) => expected[features.indexOf(feature)] === plan.wing!.code), plan.level);
      assert.equal(mine.filter((feature) => feature.properties.layer === "structure").length, 1, plan.level);
    }
    assert.equal(total, features.length, `floor ${floor}`);
  }
});

test("rooms pick the wing: Reference Reading Room is North 2, Clark is South 2, the carrels South 3", () => {
  const hatcher = mapIndex().get(HATCHER)!;
  const roomsByLevel = new Map<string, Set<string>>();
  for (const floor of [2, 3, 4]) {
    const features = read(`/floor-plans/${HATCHER}/${floor}.geojson`).features;
    for (const plan of hatcher.filter((item) => item.floor === floor)) {
      roomsByLevel.set(plan.level, roomsOnLevel(featuresForLevel(features, plan)));
    }
  }
  const level = (floor: number, rooms: string[]) => pickLevel(hatcher, { floor, rooms }, roomsByLevel)?.level;
  assert.equal(level(2, ["200"]), "N2");
  assert.equal(level(2, ["201", "203", "206"]), "N2");
  assert.equal(level(2, ["212"]), "N2");
  assert.equal(level(2, ["260J"]), "S2");
  assert.equal(level(3, ["3001", "3003"]), "S3");
  assert.equal(level(4, ["421", "421A"]), "N4");
  assert.equal(level(4, ["4049", "4050"]), "S4");
  // Only South has floor 6, whatever the hints.
  assert.equal(pickLevel(hatcher, { floor: 6, wing: "N" })?.level, "S6");
  // A named wing; the clicked footprint; otherwise the first wing.
  assert.equal(pickLevel(hatcher, { floor: 2, wing: "S" })?.level, "S2");
  assert.equal(pickLevel(hatcher, { floor: 2, wing: "south" })?.level, "S2");
  assert.equal(pickLevel(hatcher, { floor: 2, record: "1000181" })?.level, "S2");
  assert.equal(pickLevel(hatcher, { floor: 2 })?.level, "N2");
  assert.equal(pickLevel(hatcher, { floor: 11 }), null);
  assert.equal(needsWing(hatcher, { floor: 2 }), true);
  assert.equal(needsWing(hatcher, { floor: 2, wing: "N" }), false);
  assert.equal(needsWing(hatcher, { floor: 7 }), false);
  assert.equal(defaultLevel(hatcher, "1000185")?.level, "N0");
  assert.equal(defaultLevel(hatcher, "1000181")?.level, "S0");
  assert.equal(defaultLevel(hatcher, null)?.level, "N0");
  assert.equal(wingInName("Hatcher South Open Carrels", hatcher[0]!.wings), "S");
  assert.equal(wingInName("Hatcher Reference Reading Room", hatcher[0]!.wings), null);
});

test("a wing without its footprint draws nothing rather than both wings", () => {
  const hatcher = levelsByBuilding(index).get(HATCHER)!;
  const features = read(`/floor-plans/${HATCHER}/2.geojson`).features;
  assert.deepEqual(featuresForLevel(features, hatcher.find((plan) => plan.level === "N2")!), []);
});

test("both Hatcher footprints open the one Hatcher building, and both take its study color", () => {
  const hatcherRow = { slug: HATCHER, name: "Harlan H. Hatcher Graduate Library", shortName: "Hatcher", lat: 42.27615, lng: -83.73813, category: "Library/Museum" };
  const data = {
    buildings: new Map([["1000181", hatcherRow]]),
    buildingsBySlug: new Map([[HATCHER, { ...hatcherRow, recordNumber: "1000181" }]]),
  };
  const next = withWingRecords(data, mapIndex());
  assert.equal(next.buildings.get("1000185")?.slug, HATCHER);
  assert.equal(next.buildings.get("1000181")?.slug, HATCHER);
  assert.deepEqual(recordsOf(next.buildingsBySlug.get(HATCHER)), ["1000181", "1000185"]);
  // The source data is untouched.
  assert.equal(data.buildings.has("1000185"), false);
  const counts = studyCountsByRecord([{ building: { slug: HATCHER } }, { building: { slug: HATCHER } }], next.buildingsBySlug);
  assert.deepEqual([...counts], [
    ["1000181", 2],
    ["1000185", 2],
  ]);
  // A record another of our buildings already owns stays with it.
  const taken = withWingRecords(
    { buildings: new Map([["1000185", { ...hatcherRow, slug: "someone-else" }]]), buildingsBySlug: data.buildingsBySlug },
    mapIndex(),
  );
  assert.equal(taken.buildings.get("1000185")?.slug, "someone-else");
  // No wings anywhere: the same object back.
  const shapiroOnly = mapIndex(index.filter((record) => record.building !== HATCHER));
  assert.equal(withWingRecords(data, shapiroOnly), data);
});

test("South 2 colors and lists only the rooms South 2 draws, not North 2's", () => {
  const hatcher = mapIndex().get(HATCHER)!;
  const features = read(`/floor-plans/${HATCHER}/2.geojson`).features;
  const south = featuresForLevel(features, hatcher.find((plan) => plan.level === "S2")!);
  const rooms: RoomPoint[] = [...roomsOnLevel(south)].map((roomNumber) => ({ roomNumber, lng: 0, lat: 0 }));
  const place = (id: string, noise: "quiet" | "low_noise", room: string) => ({
    id,
    name: id,
    listed: true,
    floor: 2,
    noise,
    bookable: false,
    locations: [{ floor: 2, roomNumber: room, area: null }],
  });
  const spaces = [place("reference", "quiet", "200"), place("clark", "low_noise", "260J")];
  const claimed = assignRoomNoise({ floor: 2, spaces, bookable: [], rooms });
  // By floor number alone, North's reading room is claimed on South 2 too.
  assert.equal(claimed.get("200"), "quiet");
  const drawn = drawnRoomsOnly(claimed, rooms);
  assert.deepEqual([...drawn], [["260J", "low_noise"]]);
  assert.deepEqual(groupByNoise(drawn).quiet, []);
});

test("a building opened any way but a footprint click starts on its first level, North 0", () => {
  const hatcher = mapIndex().get(HATCHER)!;
  assert.equal(defaultLevel(hatcher)?.level, "N0");
});
