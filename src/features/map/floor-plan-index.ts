import type { FloorRecord } from "@/features/floor-alignment/floors";
import { deriveWings, levelId, wingKeyOf, type PlanWing, type WingGeometry, type WingSource } from "./floor-wings";

type Drawable = Pick<FloorRecord, "building" | "floor" | "sheet" | "usable" | "geojson" | "labeled"> &
  Partial<Pick<FloorRecord, "rooms" | "width" | "height" | "corners">>;

/** One MPrint sheet's placement on the map, for pixel positions measured on it. */
export type PlanSheet = { sheet: string; width: number; height: number; corners: [number, number][] };

function placementOf(record: Drawable): PlanSheet[] {
  return record.sheet && record.width && record.height && record.corners
    ? [{ sheet: record.sheet, width: record.width, height: record.height, corners: record.corners as [number, number][] }]
    : [];
}

/**
 * Floors the map can draw, by building slug, lowest floor first, one entry
 * per floor. A floor drawn on several MPrint sheets (Hatcher's north and
 * south wings) has an index record per sheet, all pointing at the floor's
 * one GeoJSON; the first usable sheet stands for the floor, the floor
 * counts as labeled when any of its sheets is, and `sheets` keeps every
 * sheet's corners for printers measured on it. The admin tools use this;
 * the map uses levelsByBuilding, which keeps Hatcher's wings apart.
 */
export function plansByBuilding<T extends Drawable>(
  records: readonly T[],
): Map<string, (T & { geojson: string; sheets: PlanSheet[] })[]> {
  const byBuilding = new Map<string, (T & { geojson: string; sheets: PlanSheet[] })[]>();
  for (const record of records) {
    if (!record.usable || !record.geojson) continue;
    const list = byBuilding.get(record.building) ?? [];
    const same = list.findIndex((plan) => plan.floor === record.floor);
    if (same === -1) {
      list.push({ ...record, geojson: record.geojson, sheets: placementOf(record) });
    } else {
      const first = list[same];
      list[same] = {
        ...first,
        labeled: first.labeled || record.labeled,
        sheets: [...first.sheets, ...placementOf(record)],
        ...(first.rooms != null || record.rooms != null ? { rooms: (first.rooms ?? 0) + (record.rooms ?? 0) } : {}),
      };
    }
    byBuilding.set(record.building, list);
  }
  for (const list of byBuilding.values()) list.sort((a, b) => a.floor - b.floor);
  return byBuilding;
}

type Leveled = Drawable & WingSource;

/** A plan as the map draws it: one wing's level (see floor-wings.ts). */
export type LevelFields = {
  geojson: string;
  sheets: PlanSheet[];
  /** "N2" for Hatcher North floor 2; "2" in a building with one wing. */
  level: string;
  /** Null in a building with one wing. */
  wing: PlanWing | null;
  /** Every wing of the building, to split a shared GeoJSON. Empty with one wing. */
  wings: PlanWing[];
};

/**
 * Plans the map can draw, by building slug, one per level. A building with
 * one footprint gets one plan per floor, as plansByBuilding. A building
 * whose sheets were fitted to several footprints (Hatcher's north and south
 * wings) gets one plan per wing and floor, wing by wing, lowest floor first;
 * the wings of one floor share its GeoJSON. Footprint polygons and FO
 * record numbers are filled in later by withWingFootprints.
 */
export function levelsByBuilding<T extends Leveled>(records: readonly T[]): Map<string, (T & LevelFields)[]> {
  const usable = new Map<string, T[]>();
  for (const record of records) {
    if (!record.usable || !record.geojson) continue;
    const list = usable.get(record.building) ?? [];
    list.push(record);
    usable.set(record.building, list);
  }
  const byBuilding = new Map<string, (T & LevelFields)[]>();
  for (const [building, list] of usable) {
    const wingsByKey = deriveWings(list);
    const wings = wingsByKey ? [...wingsByKey.values()] : [];
    const plans: (T & LevelFields)[] = [];
    for (const record of list) {
      const wing = wingsByKey?.get(wingKeyOf(record)) ?? null;
      const level = levelId(record.floor, wing);
      const same = plans.findIndex((plan) => plan.level === level);
      if (same === -1) {
        plans.push({ ...record, geojson: record.geojson!, sheets: placementOf(record), level, wing, wings });
      } else {
        const first = plans[same]!;
        plans[same] = {
          ...first,
          labeled: first.labeled || record.labeled,
          sheets: [...first.sheets, ...placementOf(record)],
          ...(first.rooms != null || record.rooms != null ? { rooms: (first.rooms ?? 0) + (record.rooms ?? 0) } : {}),
        };
      }
    }
    const order = (plan: LevelFields) => (plan.wing ? wings.findIndex((wing) => wing.code === plan.wing!.code) : 0);
    plans.sort((a, b) => order(a) - order(b) || a.floor - b.floor);
    byBuilding.set(building, plans);
  }
  return byBuilding;
}

/** What a footprint file says about its wing. */
export type FootprintInfo = { record: string | null; geometry: WingGeometry | null };

/** Read FO's record number and polygon out of a published footprint file. */
export function footprintInfo(json: unknown): FootprintInfo {
  const feature = (json ?? {}) as { properties?: { loc_ObjectNum?: unknown }; geometry?: { type?: unknown } };
  const record = feature.properties?.loc_ObjectNum;
  const type = feature.geometry?.type;
  return {
    record: typeof record === "string" || typeof record === "number" ? String(record) : null,
    geometry: type === "Polygon" || type === "MultiPolygon" ? (feature.geometry as WingGeometry) : null,
  };
}

/** Footprint files the wings of an index refer to. */
export function wingFootprints(index: ReadonlyMap<string, readonly { wings?: readonly PlanWing[] }[]>): string[] {
  const paths = new Set<string>();
  for (const plans of index.values()) {
    for (const plan of plans) for (const wing of plan.wings ?? []) if (wing.footprint) paths.add(wing.footprint);
  }
  return [...paths];
}

/** Attach each wing's FO record and polygon, by footprint path. */
export function withWingFootprints<P extends LevelFields>(
  index: ReadonlyMap<string, readonly P[]>,
  footprints: ReadonlyMap<string, FootprintInfo>,
): Map<string, P[]> {
  const next = new Map<string, P[]>();
  for (const [building, plans] of index) {
    const wings = plans[0]?.wings.map((wing) => ({ ...wing, ...footprints.get(wing.footprint) })) ?? [];
    next.set(
      building,
      plans.map((plan) => ({
        ...plan,
        wing: plan.wing ? (wings.find((wing) => wing.code === plan.wing!.code) ?? plan.wing) : null,
        wings,
      })),
    );
  }
  return next;
}

/** FO record numbers of every wing, to the building they belong to. */
export function wingRecords(index: ReadonlyMap<string, readonly { wings?: readonly PlanWing[] }[]>): Map<string, string> {
  const records = new Map<string, string>();
  for (const [building, plans] of index) {
    for (const wing of plans[0]?.wings ?? []) if (wing.record) records.set(wing.record, building);
  }
  return records;
}
