import { isUnavailable, type AvailabilityResult } from "@/lib/data/libcal";
import { openStatus, openWindow, type OpeningHours } from "@/lib/data/opening-hours";
import { minutesFrom } from "@/lib/data/room-slots";
import { detroitParts } from "@/lib/detroit";
import type { GeoPoint } from "@/lib/location";
import type { GroupSize } from "@/lib/ranking";
import type { SpotCandidate, SpotOpenState } from "@/lib/ranking/find-spot";
import { spaceMeters, type HomeSpace } from "@/features/side-view/home/places";

// Glue between what Home has loaded and the pure scorer in
// `@/lib/ranking/find-spot`. Everything here is a plain function so the edge
// cases (no hours, no location, LibCal down) are unit-tested.

/** A free room has to stay free at least this long to count. */
export const FREE_FOR_MINUTES = 30;

export type RoomRow = {
  buildingSlug: string | null;
  spaceId: string | null;
  libcalItemId: number;
  capacity: number | null;
};

export function spotOpenState(hours: OpeningHours | null, now: Date): SpotOpenState {
  const window = openWindow(hours, now);
  if (window.state === "open") return { kind: "open", minutesLeft: window.minutesLeft, label: openStatus(hours, now) };
  if (window.state === "closed") {
    return { kind: "closed", minutesUntilOpen: window.minutesUntilOpen, opensAt: window.opensAt };
  }
  return { kind: "unknown" };
}

export function buildCandidates(
  spaces: readonly HomeSpace[],
  input: {
    hoursBySlug: ReadonlyMap<string, OpeningHours | null>;
    /** Typical busyness this hour by building slug. */
    busynessByBuilding?: ReadonlyMap<string, number> | null;
    /** Free fitting rooms for a space, or null when unknown. */
    freeRooms?: ((space: HomeSpace) => number | null) | null;
    origin: GeoPoint | null;
    now: Date;
  },
): SpotCandidate<HomeSpace>[] {
  return spaces.map((space) => {
    const buildingSlug = space.building?.slug ?? null;
    const busyness = buildingSlug ? input.busynessByBuilding?.get(buildingSlug) : undefined;
    return {
      // The ranking reads `bookable` and these flags off the space itself.
      space: { ...space, isOpenLate: space.openLate, bookable: space.bookable },
      open: spotOpenState(input.hoursBySlug.get(space.slug) ?? null, input.now),
      busyness: typeof busyness === "number" ? busyness : null,
      freeRooms: input.freeRooms ? input.freeRooms(space) : null,
      walkMeters: spaceMeters(space, input.origin),
      buildingKey: buildingSlug,
    };
  });
}

function seatsNeeded(groupSize: GroupSize): number {
  if (groupSize === "4_plus") return 4;
  if (groupSize === "2_3") return 2;
  return 1;
}

/** From 9 PM a building whose rooms all read empty may be LibCal's own night block. */
export const LATE_BLOCK_FROM_MINUTES = 21 * 60;
/** Fewer rooms than this and the route never strips a block (`BLANKET_MIN_ITEMS` in libcal.ts). */
const BLOCK_MIN_ROOMS = 3;

/**
 * True when every room in the building is empty from now to the end of the
 * day, late in the evening. That is what the availability route returns after
 * it strips LibCal's "can't book the rest of tonight" block (QA-076), so the
 * rooms are not known to be free. A truly empty evening looks the same; then
 * we just say nothing about rooms.
 */
export function mayBeStrippedNightBlock(availability: AvailabilityResult, now: Date): boolean {
  if (isUnavailable(availability) || availability.items.length < BLOCK_MIN_ROOMS) return false;
  const parts = detroitParts(now);
  if (parts.minutes < LATE_BLOCK_FROM_MINUTES) return false;
  return availability.items.every((item) =>
    item.booked.every((interval) => {
      const until = minutesFrom(interval.end, parts.date);
      return until == null || until <= parts.minutes;
    }),
  );
}

/**
 * LibCal rooms in `rows` that fit the group and are free from now for at
 * least {@link FREE_FOR_MINUTES}. A room with no capacity on file counts: we
 * don't know it's too small. Null when it can't be known: availability
 * couldn't be read, the half hour runs past midnight (LibCal's grid is today
 * only), or the building may be in LibCal's night block.
 */
export function freeRoomsNow(
  rows: readonly RoomRow[],
  availability: AvailabilityResult | null | undefined,
  now: Date,
  groupSize: GroupSize,
): number | null {
  if (!availability || isUnavailable(availability)) return null;
  const parts = detroitParts(now);
  const start = parts.minutes;
  const end = start + FREE_FOR_MINUTES;
  if (end > 1440 || mayBeStrippedNightBlock(availability, now)) return null;
  const booked = new Map(availability.items.map((item) => [item.libcalItemId, item.booked]));
  const seats = seatsNeeded(groupSize);
  let free = 0;
  for (const row of rows) {
    if (row.capacity != null && row.capacity < seats) continue;
    // A room LibCal didn't return isn't known to be free.
    const intervals = booked.get(row.libcalItemId);
    if (!intervals) continue;
    const busy = intervals.some((interval) => {
      const from = minutesFrom(interval.start, parts.date);
      const until = minutesFrom(interval.end, parts.date);
      return from != null && until != null && from < end && until > start;
    });
    if (!busy) free += 1;
  }
  return free;
}

/**
 * The rooms that belong to a space: ones linked to it, or else the
 * building's unlinked rooms when Home marks the space bookable.
 */
export function roomsForSpace(space: HomeSpace, rows: readonly RoomRow[]): RoomRow[] {
  const linked = rows.filter((row) => row.spaceId != null && row.spaceId === space.id);
  if (linked.length > 0) return linked;
  if (!space.bookable || !space.building?.slug) return [];
  return rows.filter((row) => row.spaceId == null && row.buildingSlug === space.building?.slug);
}
