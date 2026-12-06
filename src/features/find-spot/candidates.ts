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

/**
 * LibCal rooms in `rows` that fit the group and are free from now for at
 * least {@link FREE_FOR_MINUTES}. Null when availability couldn't be read.
 * A room with no capacity on file counts: we don't know it's too small.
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
