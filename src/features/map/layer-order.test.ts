import assert from "node:assert/strict";
import test from "node:test";
import {
  basemapLayersToLower,
  campusDetailBeforeId,
  FLOOR_BAND_SLOTS,
  floorPlanBeforeId,
  SLOTS,
  type StackLayer,
} from "./layer-order.ts";

test("the dark basemap keeps the floor plan above its building footprint", () => {
  const layers = [
    { id: "water", type: "fill" },
    { id: "water_name", type: "symbol" },
    { id: "building", type: "fill" },
    { id: "highway_minor", type: "line" },
    { id: "highway_name_other", type: "symbol" },
    { id: "boundary_country_z5-", type: "line" },
    { id: "place_other", type: "symbol" },
  ];
  const before = floorPlanBeforeId(layers);
  assert.equal(before, "place_other");
  assert.ok(layers.findIndex((layer) => layer.id === before) > layers.findIndex((layer) => layer.id === "building"));
});

test("the light basemap still anchors the floor plan under its labels", () => {
  const layers = [
    { id: "building", type: "fill" },
    { id: "highway_minor", type: "line" },
    { id: "boundary_disputed", type: "line" },
    { id: "waterway_line_label", type: "symbol" },
    { id: "label_city", type: "symbol" },
  ];
  assert.equal(floorPlanBeforeId(layers), "waterway_line_label");
});

test("our own layers do not move the anchor", () => {
  // The order once the map is up: campus detail under the first label, our
  // fills in the floor-plan band, and the hit area, outline, and curb ramps
  // under the overlays slot. All of ours read GeoJSON.
  const ours = (id: string, type: string) => ({ id, type, sourceType: "geojson" });
  const layers = [
    { id: "water", type: "fill", sourceType: "vector" },
    ours("fo-9-fill", "fill"),
    { id: "slot-campus-detail", type: "background" },
    { id: "water_name", type: "symbol", sourceType: "vector" },
    { id: "building", type: "fill", sourceType: "vector" },
    { id: "boundary_country_z5-", type: "line", sourceType: "vector" },
    ours("study-buildings", "fill"),
    ours("not-study-buildings", "fill"),
    ours("floor-plan-rooms", "fill"),
    { id: "slot-floor-plans", type: "background" },
    { id: "place_other", type: "symbol", sourceType: "vector" },
    ours("buildings-hit", "fill"),
    ours("building-selected-fill", "fill"),
    ours("building-selected-outline", "line"),
    ours("floor-plan-labels", "symbol"),
    ours("curb-ramps", "line"),
    ours("accessible-entrances", "circle"),
    { id: "slot-overlays", type: "background" },
  ];
  assert.equal(floorPlanBeforeId(layers), "place_other");
});

test("campus detail stays under the first basemap label, not under our noise glyphs", () => {
  const layers = [
    { id: "building", type: "fill", sourceType: "vector" },
    { id: "fo-9-fill", type: "fill", sourceType: "geojson" },
    { id: "slot-campus-detail", type: "background" },
    { id: "floor-plan-rooms", type: "fill", sourceType: "geojson" },
    { id: "floor-noise-glyph", type: "symbol", sourceType: "geojson" },
    { id: "slot-floor-plans", type: "background" },
    { id: "waterway_line_label", type: "symbol", sourceType: "vector" },
    { id: "floor-plan-labels", type: "symbol", sourceType: "geojson" },
  ];
  assert.equal(campusDetailBeforeId(layers), "waterway_line_label");
  assert.equal(floorPlanBeforeId(layers), "waterway_line_label");
});

// What map.moveLayer(id, beforeId) does to the list.
function lower(layers: StackLayer[]) {
  const move = basemapLayersToLower(layers);
  if (!move) return layers;
  const moved = layers.filter((layer) => move.ids.includes(layer.id));
  const rest = layers.filter((layer) => !move.ids.includes(layer.id));
  const at = rest.findIndex((layer) => layer.id === move.beforeId);
  return [...rest.slice(0, at), ...moved, ...rest.slice(at)];
}

test("the dark basemap's late fills move under its first label, so no label sits under the floor plan", () => {
  const layers = lower([
    { id: "water", type: "fill" },
    { id: "water_name", type: "symbol" },
    { id: "building", type: "fill" },
    { id: "highway_minor", type: "line" },
    { id: "highway_name_other", type: "symbol" },
    { id: "boundary_country_z5-", type: "line" },
    { id: "place_other", type: "symbol" },
  ]);
  assert.deepEqual(
    layers.map((layer) => layer.id),
    ["water", "building", "highway_minor", "boundary_country_z5-", "water_name", "highway_name_other", "place_other"],
  );
  const before = floorPlanBeforeId(layers);
  assert.equal(before, "water_name");
  assert.equal(campusDetailBeforeId(layers), "water_name");
  assert.equal(basemapLayersToLower(layers), null);
});

test("the light basemap is already in order", () => {
  const layers = [
    { id: "building", type: "fill" },
    { id: "highway_minor", type: "line" },
    { id: "waterway_line_label", type: "symbol" },
    { id: "label_city", type: "symbol" },
  ];
  assert.equal(basemapLayersToLower(layers), null);
});

test("our own layers are never moved", () => {
  const layers = [
    { id: "water_name", type: "symbol", sourceType: "vector" },
    { id: "floor-plan-rooms", type: "fill", sourceType: "geojson" },
    { id: "slot-floor-plans", type: "background" },
  ];
  assert.equal(basemapLayersToLower(layers), null);
});

// What map.addLayer(layer, beforeId) does to the list: MapLibre refuses a
// beforeId that isn't in the stack (and drops the layer), so that throws here.
function add(stack: string[], id: string, beforeId?: string) {
  if (beforeId === undefined) return [...stack, id];
  const at = stack.indexOf(beforeId);
  if (at < 0) throw new Error(`Cannot add layer "${id}" before non-existing layer "${beforeId}".`);
  return [...stack.slice(0, at), id, ...stack.slice(at)];
}

// The floor-plan band as LayerSlots builds it over a basemap, then the
// layers that use it, added in `order`.
function band(order: readonly (readonly [string, string])[]) {
  let stack = ["water", "building", "water_name"];
  stack = add(stack, SLOTS.campusDetail, "water_name");
  for (const slot of FLOOR_BAND_SLOTS) stack = add(stack, slot, "water_name");
  stack = add(stack, SLOTS.overlays);
  for (const [id, beforeId] of order) stack = add(stack, id, beforeId);
  return stack;
}

test("the floor plate sits right under the floor plan, whichever mounts first", () => {
  const plate = ["floor-plan-plate", SLOTS.floorPlate] as const;
  const study = ["study-buildings", SLOTS.buildingColors] as const;
  const plan = [
    ["floor-plan-structure", SLOTS.floorPlans],
    ["floor-plan-rooms", SLOTS.floorPlans],
  ] as const;
  for (const order of [
    [plate, ...plan, study],
    [...plan, plate, study],
    [study, ...plan, plate],
  ]) {
    const stack = band(order);
    const at = (id: string) => stack.indexOf(id);
    assert.ok(at("study-buildings") < at("floor-plan-plate"), stack.join(" "));
    assert.ok(at("floor-plan-plate") < at("floor-plan-structure"), stack.join(" "));
    assert.ok(at("floor-plan-structure") < at("floor-plan-rooms"), stack.join(" "));
    // Only invisible slots between the plate and the structure it hides the basemap under.
    const between = stack.slice(at("floor-plan-plate") + 1, at("floor-plan-structure"));
    assert.ok(between.every((id) => id.startsWith("slot-")), between.join(" "));
    // And the whole band stays under the basemap's labels.
    assert.ok(at("floor-plan-rooms") < at("water_name"), stack.join(" "));
  }
});
