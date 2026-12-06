import type { AvailabilityResult } from "@/lib/data/libcal";
import type { OpeningHours } from "@/lib/data/opening-hours";
import type { GeoPoint } from "@/lib/location";
import type { GroupSize } from "@/lib/ranking";
import { findSpots, type FindSpotContext, type FindSpotResult } from "@/lib/ranking/find-spot";
import { hasStudyPreferences, type StudyPreferences } from "@/lib/settings/model";
import { spaceFiltersActive, type SpaceFilters } from "@/features/map/space-filters";
import { matchesFilters, type HomeSpace } from "@/features/side-view/home/places";
import { buildCandidates, freeRoomsNow, roomsForSpace, type RoomRow } from "./candidates";

/** The best pick plus up to three more for "Try another". */
export const PICKS = 4;
/** How many top places get a LibCal check when a group needs a room. */
const ROOM_SHORTLIST = 8;
/** At most this many buildings are asked about rooms, in parallel. */
const ROOM_BUILDINGS = 3;

export type FindInput = {
  spaces: readonly HomeSpace[];
  hoursBySlug: ReadonlyMap<string, OpeningHours | null>;
  groupSize: GroupSize | null;
  study: StudyPreferences | null;
  filters: SpaceFilters;
  origin: GeoPoint | null;
  now: Date;
};

export type FindLoaders = {
  busyness: (now: Date) => Promise<ReadonlyMap<string, number> | null>;
  roomRows: () => Promise<RoomRow[] | null>;
  availability: (buildingSlug: string) => Promise<AvailabilityResult>;
  /** Per optional read. Defaults to 3 seconds. */
  timeoutMs?: number;
  onError?: (error: unknown) => void;
};

/** Resolves to `fallback` if `promise` takes longer than `ms` or rejects. */
export function settleWithin<T>(
  promise: Promise<T>,
  ms: number,
  fallback: T,
  onError?: (error: unknown) => void,
): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        onError?.(error);
        resolve(fallback);
      },
    );
  });
}

/**
 * Home's chips hide places; the pick honours them too. If they hide
 * everything, it falls back to every place rather than finding nothing.
 */
export function poolFor(spaces: readonly HomeSpace[], filters: SpaceFilters): readonly HomeSpace[] {
  if (!spaceFiltersActive(filters)) return spaces;
  const kept = spaces.filter((space) => matchesFilters(space, filters));
  return kept.length > 0 ? kept : spaces;
}

export function contextFor(input: Pick<FindInput, "study" | "groupSize" | "filters">): FindSpotContext {
  return {
    preferences: input.study && hasStudyPreferences(input.study) ? input.study : undefined,
    groupSize: input.groupSize,
    chips: {
      quiet: input.filters.quiet,
      openLate: input.filters.openLate,
      dimLighting: input.filters.dimLighting,
      bookable: input.filters.bookable,
    },
  };
}

/**
 * One "Find me a spot" answer. Typical busyness is read for every building;
 * a group of 2+ also gets LibCal's free rooms for the top few buildings.
 * Every read is optional and bounded by `timeoutMs`.
 */
export async function findSpotNow(input: FindInput, loaders: FindLoaders): Promise<FindSpotResult<HomeSpace>> {
  const timeout = loaders.timeoutMs ?? 3000;
  const pool = poolFor(input.spaces, input.filters);
  const context = contextFor(input);
  if (pool.length === 0) return { mode: "none", picks: [] };

  const busyness = await settleWithin(loaders.busyness(input.now), timeout, null, loaders.onError);
  const base = { hoursBySlug: input.hoursBySlug, busynessByBuilding: busyness, origin: input.origin, now: input.now };
  const first = findSpots(buildCandidates(pool, base), context, { limit: ROOM_SHORTLIST });

  const group = input.groupSize;
  if (first.mode !== "open" || (group !== "2_3" && group !== "4_plus")) {
    return { mode: first.mode, picks: first.picks.slice(0, PICKS) };
  }

  const rows = await settleWithin(loaders.roomRows(), timeout, null, loaders.onError);
  if (!rows || rows.length === 0) return { mode: first.mode, picks: first.picks.slice(0, PICKS) };

  // Ask LibCal only about buildings near the top that have rooms for these places.
  const buildings: string[] = [];
  for (const pick of first.picks) {
    const slug = pick.space.building?.slug;
    if (!slug || buildings.includes(slug) || roomsForSpace(pick.space, rows).length === 0) continue;
    buildings.push(slug);
    if (buildings.length >= ROOM_BUILDINGS) break;
  }
  if (buildings.length === 0) return { mode: first.mode, picks: first.picks.slice(0, PICKS) };

  const results = await Promise.all(
    buildings.map((slug) =>
      settleWithin(loaders.availability(slug), timeout, null as AvailabilityResult | null, loaders.onError),
    ),
  );
  const availability = new Map(buildings.map((slug, index) => [slug, results[index] ?? null]));
  const freeRooms = (space: HomeSpace) => {
    const slug = space.building?.slug;
    if (!slug || !availability.has(slug)) return null;
    const own = roomsForSpace(space, rows);
    if (own.length === 0) return null;
    return freeRoomsNow(own, availability.get(slug), input.now, group);
  };
  return findSpots(buildCandidates(pool, { ...base, freeRooms }), context, { limit: PICKS });
}
