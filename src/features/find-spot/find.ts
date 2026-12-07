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
/** At most this many buildings are asked about rooms, in parallel. */
const ROOM_BUILDINGS = 3;
/** Busyness, the room list and LibCal together never hold a pick up longer than this. */
export const OPTIONAL_READS_BUDGET_MS = 4000;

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
  /**
   * Total wait for every optional read together. Defaults to
   * {@link OPTIONAL_READS_BUDGET_MS}; reads still out by then are skipped.
   */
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
 * Every read is optional. Busyness and the room list start together, and
 * all of them share one `timeoutMs` budget, so a pick never waits longer.
 */
export async function findSpotNow(input: FindInput, loaders: FindLoaders): Promise<FindSpotResult<HomeSpace>> {
  const deadline = Date.now() + (loaders.timeoutMs ?? OPTIONAL_READS_BUDGET_MS);
  const remaining = () => Math.max(0, deadline - Date.now());
  const pool = poolFor(input.spaces, input.filters);
  const context = contextFor(input);
  if (pool.length === 0) return { mode: "none", picks: [] };

  const group = input.groupSize;
  const wantsRooms = group === "2_3" || group === "4_plus";
  const [busyness, rows] = await Promise.all([
    settleWithin(loaders.busyness(input.now), remaining(), null, loaders.onError),
    wantsRooms ? settleWithin(loaders.roomRows(), remaining(), null, loaders.onError) : Promise.resolve(null),
  ]);
  const base = { hoursBySlug: input.hoursBySlug, busynessByBuilding: busyness, origin: input.origin, now: input.now };
  // Ranked in full: a group's room space can sit below open areas until LibCal is read.
  const first = findSpots(buildCandidates(pool, base), context, { limit: pool.length });

  if (first.mode !== "open" || !wantsRooms || !rows || rows.length === 0 || remaining() === 0) {
    return { mode: first.mode, picks: first.picks.slice(0, PICKS) };
  }

  // Ask LibCal only about the best-placed buildings with rooms for these places.
  const buildings: string[] = [];
  for (const pick of first.picks) {
    const slug = pick.space.building?.slug;
    if (!slug || buildings.includes(slug) || roomsForSpace(pick.space, rows).length === 0) continue;
    buildings.push(slug);
    if (buildings.length >= ROOM_BUILDINGS) break;
  }
  if (buildings.length === 0) return { mode: first.mode, picks: first.picks.slice(0, PICKS) };

  const roomGroup: GroupSize = group === "4_plus" ? "4_plus" : "2_3";
  const budget = remaining();
  const results = await Promise.all(
    buildings.map((slug) =>
      settleWithin(loaders.availability(slug), budget, null as AvailabilityResult | null, loaders.onError),
    ),
  );
  const availability = new Map(buildings.map((slug, index) => [slug, results[index] ?? null]));
  const freeRooms = (space: HomeSpace) => {
    const slug = space.building?.slug;
    if (!slug || !availability.has(slug)) return null;
    const own = roomsForSpace(space, rows);
    if (own.length === 0) return null;
    return freeRoomsNow(own, availability.get(slug), input.now, roomGroup);
  };
  return findSpots(buildCandidates(pool, { ...base, freeRooms }), context, { limit: PICKS });
}
