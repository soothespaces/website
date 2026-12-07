// The 3D view: every campus footprint extruded, and the open building drawn
// as a layered cake of its floor plans, one slab per floor up to the floor
// on screen. Heights are notional (MPrint sheets don't give them); what
// matters is the order of the floors and where the ground is.

/** Meters from one floor to the next. */
export const FLOOR_HEIGHT = 4;

/** The gap between slabs, so the floors read as separate layers. */
export const SLAB_GAP = 0.8;

/** How tall the open floor's walls are drawn. */
export const WALL_HEIGHT = 1.6;

/** Floors given to a footprint with no floor plans. */
export const DEFAULT_FLOORS = 3;

/** How far the cut-away block of earth reaches past the building, in meters. */
export const EARTH_MARGIN = 8;

export type StackPlan = {
  level: string;
  floor: number;
  wing?: { code: string } | null;
  sheets?: readonly { sheet: string }[];
};

export type StackSlab = {
  level: string;
  floor: number;
  sheets: string[];
  base: number;
  top: number;
  current: boolean;
};

export type Stack = {
  /** Height of the ground in the stack: 0 unless the building has basements. */
  ground: number;
  /** Floors from the lowest up to the one on screen. */
  slabs: StackSlab[];
  /** Where the open floor's slab starts. */
  floorBase: number;
};

/** Floors below 1 are under the ground: 0 is a basement, -1 below it. */
export function isBelowGround(floor: number) {
  return floor < 1;
}

/**
 * The open building's floors as a stack. A wing's level (Hatcher North 2)
 * stacks only that wing's floors; the other wing stays a plain extrusion.
 * MapLibre can't draw below the ground, so a building with basements is
 * lifted by their height and `ground` is where the street would be.
 */
export function stackFor(plans: readonly StackPlan[], current: StackPlan): Stack {
  const wing = current.wing?.code ?? null;
  const levels = plans.filter((plan) => (plan.wing?.code ?? null) === wing).sort((a, b) => a.floor - b.floor);
  const index = levels.findIndex((plan) => plan.level === current.level);
  const ground = levels.filter((plan) => isBelowGround(plan.floor)).length * FLOOR_HEIGHT;
  if (index < 0) return { ground, slabs: [], floorBase: 0 };
  const slabs = levels.slice(0, index + 1).map((plan, k) => ({
    level: plan.level,
    floor: plan.floor,
    sheets: (plan.sheets ?? []).map((sheet) => sheet.sheet),
    base: k * FLOOR_HEIGHT,
    top: k * FLOOR_HEIGHT + FLOOR_HEIGHT - SLAB_GAP,
    current: k === index,
  }));
  return { ground, slabs, floorBase: index * FLOOR_HEIGHT };
}

type IndexedPlan = { floor: number; wing?: { code: string; record?: string | null } | null };

/**
 * How tall to draw each FO footprint, by record number: its floor plans'
 * floors above the ground, at FLOOR_HEIGHT each. Each wing of a building
 * drawn on several footprints (Hatcher) gets its own. Footprints missing
 * here get DEFAULT_FLOORS.
 */
export function heightsByRecord(
  index: ReadonlyMap<string, readonly IndexedPlan[]>,
  recordOf: (slug: string) => string | null | undefined,
): Map<string, number> {
  const floors = new Map<string, Set<number>>();
  for (const [slug, plans] of index) {
    for (const plan of plans) {
      const record = plan.wing ? plan.wing.record : recordOf(slug);
      if (!record || isBelowGround(plan.floor)) continue;
      const set = floors.get(record) ?? new Set<number>();
      set.add(plan.floor);
      floors.set(record, set);
    }
  }
  const heights = new Map<string, number>();
  for (const [record, set] of floors) heights.set(record, Math.max(...set) * FLOOR_HEIGHT);
  return heights;
}

type Ring = [number, number][];

/** [west, south, east, north] of every coordinate in these geometries. */
export function boundsOf(geometries: readonly GeoJSON.Geometry[]): [number, number, number, number] | null {
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const geometry of geometries) {
    const polygons =
      geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
    for (const polygon of polygons) {
      for (const [lng, lat] of polygon[0] ?? []) {
        west = Math.min(west, lng);
        south = Math.min(south, lat);
        east = Math.max(east, lng);
        north = Math.max(north, lat);
      }
    }
  }
  return west === Infinity ? null : [west, south, east, north];
}

const METERS_PER_DEGREE = 111_320;

function grow([west, south, east, north]: [number, number, number, number], meters: number): Ring {
  const dLat = meters / METERS_PER_DEGREE;
  const dLng = meters / (METERS_PER_DEGREE * Math.cos((((south + north) / 2) * Math.PI) / 180));
  return [
    [west - dLng, south - dLat],
    [east + dLng, south - dLat],
    [east + dLng, north + dLat],
    [west - dLng, north + dLat],
    [west - dLng, south - dLat],
  ];
}

/**
 * The block of earth a building with basements stands in: a square collar
 * EARTH_MARGIN past the building, with a pit a little bigger than the
 * building, so its basements show through the cut.
 */
export function earthCollar(bounds: [number, number, number, number]): GeoJSON.Polygon {
  return { type: "Polygon", coordinates: [grow(bounds, EARTH_MARGIN), grow(bounds, 1.5).reverse()] };
}
