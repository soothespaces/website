import { wingRecords } from "./floor-plan-index";
import type { PlanWing } from "./floor-wings";
import type { MapData } from "./use-map-data";

/** Every FO footprint of a building: its own record, then any wing's. */
export function recordsOf(building: { recordNumber: string | null; records?: readonly string[] } | null | undefined): string[] {
  if (!building) return [];
  const records = building.records?.length ? building.records : building.recordNumber ? [building.recordNumber] : [];
  return [...new Set(records)];
}

/**
 * Our buildings can cover more than one FO footprint. The database keeps one
 * record number per building (Hatcher's is 1000181, the south wing), and FO
 * draws Hatcher's north wing as a building of its own (1000185). The floor
 * index knows each wing's footprint record, so this adds those records:
 * `buildings` maps them to the building, so a click on either wing opens it,
 * and `buildingsBySlug` lists them in `records`, for the outline, the study
 * color, entrances and the camera. A record FO already gives to another of
 * our buildings stays with that building.
 */
export function withWingRecords<D extends Pick<MapData, "buildings" | "buildingsBySlug">>(
  data: D,
  index: ReadonlyMap<string, readonly { wings?: readonly PlanWing[] }[]>,
): D {
  const wings = wingRecords(index);
  if (wings.size === 0) return data;
  let buildings: MapData["buildings"] | null = null;
  let bySlug: MapData["buildingsBySlug"] | null = null;
  for (const [record, slug] of wings) {
    const ours = (bySlug ?? data.buildingsBySlug).get(slug);
    if (!ours) continue;
    const owner = data.buildings.get(record);
    if (owner && owner.slug !== slug) continue;
    if (!owner) {
      buildings ??= new Map(data.buildings);
      buildings.set(record, {
        slug: ours.slug,
        name: ours.name,
        shortName: ours.shortName,
        lat: ours.lat,
        lng: ours.lng,
        category: ours.category,
      });
    }
    const records = recordsOf(ours);
    if (!records.includes(record)) {
      bySlug ??= new Map(data.buildingsBySlug);
      bySlug.set(slug, { ...ours, records: [...records, record] });
    }
  }
  if (!buildings && !bySlug) return data;
  return { ...data, buildings: buildings ?? data.buildings, buildingsBySlug: bySlug ?? data.buildingsBySlug };
}
