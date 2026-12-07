// Named positions in the layer stack. Each slot is an invisible layer;
// features add their layers with beforeId={SLOTS.x}, which puts them just
// under that slot's marker, so bands stay in this order (bottom to top) no
// matter which component mounts first:
//
//   basemap land, roads, buildings
//   campusDetail   FO's campus basemap (lawns, sidewalks, buildings, trees)
//   buildingColors footprints colored by study-space count, and the cross
//   floorPlate     the open building's footprint, painted card color under its plan
//   floorPlans     floor-plan images and room zones, above building footprints
//   basemap labels
//   overlays       entrances, curb ramps, the selected building's outline
//
// Study-space pins are DOM markers, so they sit above every layer.
export const SLOTS = {
  campusDetail: "slot-campus-detail",
  // Its own band, so a study color that loads after the floor plan still
  // goes under it.
  buildingColors: "slot-building-colors",
  // Its own band too: the plate has to sit under the plan's structure, and
  // anchoring it to that layer failed whenever the plate was added first
  // ("Cannot add layer floor-plan-plate before non-existing layer").
  floorPlate: "slot-floor-plate",
  floorPlans: "slot-floor-plans",
  overlays: "slot-overlays",
} as const;

// The slots between the basemap's fills and its labels, bottom to top.
// LayerSlots adds each under the same anchor, in this order.
export const FLOOR_BAND_SLOTS = [SLOTS.buildingColors, SLOTS.floorPlate, SLOTS.floorPlans] as const;

const COVERED = new Set(["background", "fill", "fill-extrusion", "line", "heatmap", "hillshade", "raster"]);

// Our own layers read GeoJSON or image sources, and the slots are ours too.
// The basemap's layers read its vector or raster tiles.
const OWN_SOURCES = new Set(["geojson", "image", "video"]);

export type StackLayer = { id: string; type: string; sourceType?: string };

function isBasemap(layer: StackLayer) {
  return !layer.id.startsWith("slot-") && !OWN_SOURCES.has(layer.sourceType ?? "");
}

// Campus detail goes under the basemap's first label. Our own symbol layers
// (the noise glyphs sit in the floor-plan band) must not count, or the slot
// jumps above the floor plan and a theme change redraws FO's buildings over it.
export function campusDetailBeforeId(layers: StackLayer[]): string | undefined {
  return layers.find((layer) => isBasemap(layer) && layer.type === "symbol")?.id;
}

// The floor plan has to sit above the basemap's own footprints. Some styles
// draw those footprints after their first symbol layer, so "the first label"
// is not high enough and the building covers the plan. Only the basemap's
// layers count: our fills (the building hit area, study colors, curb ramps)
// would otherwise drag the slot above every label and the selection outline.
export function floorPlanBeforeId(layers: StackLayer[]): string | undefined {
  const basemap = layers.filter(isBasemap);
  for (let index = basemap.length - 1; index >= 0; index--) {
    const layer = basemap[index];
    if (!layer || !COVERED.has(layer.type)) continue;
    return basemap[index + 1]?.id;
  }
  return undefined;
}

// Some styles (the dark one) draw fills and lines after their first label:
// building footprints, minor roads, boundaries. The floor plan has to sit
// above those footprints, so on its own it would end up above those early
// labels too and hide them (QA-013). Lowering those fills and lines to just
// under the first label puts every basemap label above every basemap fill,
// as the light style already is, so the plan fits between them. Returns the
// layers to move, in order, and the label to move them under. Empty once
// the stack is in order, so calling it again changes nothing.
export function basemapLayersToLower(layers: StackLayer[]): { ids: string[]; beforeId: string } | null {
  const basemap = layers.filter(isBasemap);
  const first = basemap.findIndex((layer) => layer.type === "symbol");
  if (first < 0) return null;
  const ids = basemap.slice(first + 1).filter((layer) => COVERED.has(layer.type)).map((layer) => layer.id);
  const beforeId = basemap[first]?.id;
  return ids.length && beforeId ? { ids, beforeId } : null;
}
