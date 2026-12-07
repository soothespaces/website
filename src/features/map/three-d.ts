// The 3D view: every campus footprint extruded, and the open building drawn
// as a layered cake of its floor plans, one slab per floor up to the floor
// on screen, basements below the ground. Heights are notional (MPrint sheets
// don't give them); what matters is the order of the floors and where the
// ground is.

/** Meters from one floor to the next. */
export const FLOOR_HEIGHT = 4;

/** The gap between slabs, so the floors read as separate layers. */
export const SLAB_GAP = 0.8;

/** Floors given to a footprint with no floor plans. */
export const DEFAULT_FLOORS = 3;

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
  /** Height of the floor in meters: 0 at the street, negative underground. */
  base: number;
  top: number;
  current: boolean;
};

export type Stack = {
  /** Floors from the lowest up to the one on screen. */
  slabs: StackSlab[];
  /** Where the open floor is: 0 for the ground floor, -4 for a basement. */
  floorBase: number;
};

/** Floors below 1 are under the ground: 0 is a basement, -1 below it. */
export function isBelowGround(floor: number) {
  return floor < 1;
}

/**
 * The open building's floors as a stack, at their real heights: floor 1 is
 * the street, each basement (0, -1) a floor further down. A
 * wing's level (Hatcher North 2) stacks only that wing's floors; the other
 * wing stays a plain extrusion.
 */
export function stackFor(plans: readonly StackPlan[], current: StackPlan): Stack {
  const wing = current.wing?.code ?? null;
  const levels = plans.filter((plan) => (plan.wing?.code ?? null) === wing).sort((a, b) => a.floor - b.floor);
  const index = levels.findIndex((plan) => plan.level === current.level);
  if (index < 0) return { slabs: [], floorBase: 0 };
  // By floor number, not position in the list: a building whose middle
  // floors aren't drawn (Union 2-4) keeps its upper floors at their height.
  const heightOf = (floor: number) => (floor - 1) * FLOOR_HEIGHT;
  const slabs = levels.slice(0, index + 1).map((plan, k) => {
    const base = heightOf(plan.floor);
    return {
      level: plan.level,
      floor: plan.floor,
      sheets: (plan.sheets ?? []).map((sheet) => sheet.sheet),
      base,
      top: base + FLOOR_HEIGHT - SLAB_GAP,
      current: k === index,
    };
  });
  return { slabs, floorBase: heightOf(levels[index]!.floor) };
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
