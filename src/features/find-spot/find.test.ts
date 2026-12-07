import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { resolveOpeningHours, type OpeningHourRow, type OpeningHours } from "@/lib/data/opening-hours";
import { DEFAULT_STUDY } from "@/lib/settings/model";
import { EMPTY_SPACE_FILTERS } from "@/features/map/space-filters";
import type { HomeSpace } from "@/features/side-view/home/places";
import {
  buildCandidates,
  freeRoomsNow,
  mayBeStrippedNightBlock,
  roomsForSpace,
  spotOpenState,
  type RoomRow,
} from "./candidates.ts";
import { findSpotNow, poolFor, settleWithin, type FindInput, type FindLoaders } from "./find.ts";

// Tuesday 2026-10-20, 8 PM in Detroit.
const EVENING = new Date("2026-10-21T00:00:00Z");
// Wednesday 2026-10-21, 3 AM in Detroit.
const LATE_NIGHT = new Date("2026-10-21T07:00:00Z");

const SHAPIRO = { slug: "shapiro", name: "Shapiro Library", short_name: "Shapiro", lat: 42.2753, lng: -83.7372 };
const DUDE = { slug: "dude", name: "Duderstadt Center", short_name: "Duderstadt", lat: 42.2911, lng: -83.7163 };

function place(overrides: Partial<HomeSpace> & Pick<HomeSpace, "slug" | "name">): HomeSpace {
  return {
    id: overrides.slug,
    summary: null,
    floor_label: null,
    noise_level: null,
    features: [],
    lat: null,
    lng: null,
    building: SHAPIRO,
    capacity: null,
    light_level: null,
    open: false,
    openLabel: null,
    openLate: false,
    bookable: false,
    dim: false,
    ...overrides,
  };
}

function weekRows(opens: string, closes: string, building: string): OpeningHourRow[] {
  return [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    buildingSlug: building,
    spaceId: null,
    validFrom: "2026-01-01",
    validUntil: "2026-12-31",
    weekday,
    opens,
    closes,
    access: "public",
  }));
}

function hoursFor(opens: string, closes: string): OpeningHours {
  return resolveOpeningHours(weekRows(opens, closes, "x"), "2026-10-20")!;
}

const LATE = hoursFor("08:00:00", "02:00:00"); // 8 AM – 2 AM
const DAY = hoursFor("09:00:00", "17:00:00"); // 9 AM – 5 PM
const EARLY = hoursFor("07:00:00", "22:00:00"); // 7 AM – 10 PM

const QUIET = place({ slug: "quiet", name: "Reading Room", noise_level: "quiet", features: ["natural_light"] });
const LOUD = place({ slug: "loud", name: "Atrium", noise_level: "loud", building: DUDE });
const ROOMS = place({
  slug: "rooms",
  name: "Group Study Rooms",
  noise_level: "conversational",
  bookable: true,
  features: ["group_rooms", "bookable"],
});

function input(overrides: Partial<FindInput> = {}): FindInput {
  return {
    spaces: [QUIET, LOUD, ROOMS],
    hoursBySlug: new Map([
      ["quiet", LATE],
      ["loud", LATE],
      ["rooms", LATE],
    ]),
    groupSize: null,
    study: DEFAULT_STUDY,
    filters: EMPTY_SPACE_FILTERS,
    origin: null,
    now: EVENING,
    ...overrides,
  };
}

const NEVER = new Promise<never>(() => {});

function loaders(overrides: Partial<FindLoaders> = {}): FindLoaders & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    busyness: async () => null,
    roomRows: async () => null,
    availability: async (slug) => {
      asked.push(slug);
      return { status: "unavailable" };
    },
    timeoutMs: 50,
    ...overrides,
  };
}

describe("spotOpenState", () => {
  it("maps hours to open, closed with a time, or unknown", () => {
    assert.deepEqual(spotOpenState(LATE, EVENING), { kind: "open", minutesLeft: 360, label: "Open until 2 AM" });
    assert.deepEqual(spotOpenState(DAY, EVENING), { kind: "closed", minutesUntilOpen: 780, opensAt: "tomorrow at 9 AM" });
    assert.deepEqual(spotOpenState(null, EVENING), { kind: "unknown" });
  });
});

describe("buildCandidates", () => {
  it("adds the walk only when there is a position", () => {
    const [without] = buildCandidates([QUIET], { hoursBySlug: new Map(), origin: null, now: EVENING });
    assert.equal(without!.walkMeters, null);
    const [withFix] = buildCandidates([QUIET], {
      hoursBySlug: new Map(),
      origin: { latitude: 42.2762, longitude: -83.7372 },
      now: EVENING,
    });
    assert.ok(withFix!.walkMeters! > 50 && withFix!.walkMeters! < 150);
  });

  it("reads busyness by building and leaves it null when unknown", () => {
    const busy = new Map([["shapiro", 30]]);
    const candidates = buildCandidates([QUIET, LOUD], { hoursBySlug: new Map(), busynessByBuilding: busy, origin: null, now: EVENING });
    assert.deepEqual(
      candidates.map((candidate) => candidate.busyness),
      [30, null],
    );
  });
});

describe("free rooms", () => {
  const rows: RoomRow[] = [
    { buildingSlug: "shapiro", spaceId: null, libcalItemId: 1, capacity: 6 },
    { buildingSlug: "shapiro", spaceId: null, libcalItemId: 2, capacity: 2 },
    { buildingSlug: "shapiro", spaceId: null, libcalItemId: 3, capacity: null },
  ];

  it("counts rooms that fit and stay free for half an hour", () => {
    const availability = {
      items: [
        { libcalItemId: 1, booked: [{ start: "2026-10-20 20:15:00", end: "2026-10-20 21:00:00" }] },
        { libcalItemId: 2, booked: [] },
        { libcalItemId: 3, booked: [{ start: "2026-10-20 18:00:00", end: "2026-10-20 19:00:00" }] },
      ],
    };
    // Room 1 is booked from 8:15, inside the half hour. Room 2 is too small for 4.
    assert.equal(freeRoomsNow(rows, availability, EVENING, "4_plus"), 1);
    assert.equal(freeRoomsNow(rows, availability, EVENING, "2_3"), 2);
  });

  it("is unknown when LibCal can't be read, and skips rooms LibCal didn't return", () => {
    assert.equal(freeRoomsNow(rows, { status: "unavailable" }, EVENING, "2_3"), null);
    assert.equal(freeRoomsNow(rows, null, EVENING, "2_3"), null);
    assert.equal(freeRoomsNow(rows, { items: [] }, EVENING, "2_3"), 0);
  });

  it("doesn't claim free rooms when LibCal's night block may have been stripped", () => {
    // Tuesday 11:25 PM: every room empty for the rest of the day.
    const lateNight = new Date("2026-10-21T03:25:00Z");
    const emptyNight = {
      items: [
        { libcalItemId: 1, booked: [{ start: "2026-10-20 18:00:00", end: "2026-10-20 19:00:00" }] },
        { libcalItemId: 2, booked: [] },
        { libcalItemId: 3, booked: [] },
      ],
    };
    assert.equal(mayBeStrippedNightBlock(emptyNight, lateNight), true);
    assert.equal(freeRoomsNow(rows, emptyNight, lateNight, "2_3"), null);
    // The same empty grid at 8 PM is believed.
    assert.equal(mayBeStrippedNightBlock(emptyNight, EVENING), false);
    assert.equal(freeRoomsNow(rows, emptyNight, EVENING, "2_3"), 3);
    // Late, but one room is still booked ahead: the block wasn't stripped.
    const someBooked = {
      items: [
        ...emptyNight.items.slice(0, 2),
        { libcalItemId: 3, booked: [{ start: "2026-10-20 23:00:00", end: "2026-10-20 23:59:00" }] },
      ],
    };
    assert.equal(freeRoomsNow(rows, someBooked, new Date("2026-10-21T01:30:00Z"), "2_3"), 3);
    // 11:45 PM: the half hour runs past LibCal's day.
    assert.equal(freeRoomsNow(rows, someBooked, new Date("2026-10-21T03:45:00Z"), "2_3"), null);
  });

  it("belongs to a linked space first, else to a bookable space in the building", () => {
    const linked: RoomRow[] = [...rows, { buildingSlug: "shapiro", spaceId: "rooms", libcalItemId: 9, capacity: 8 }];
    assert.deepEqual(
      roomsForSpace(ROOMS, linked).map((row) => row.libcalItemId),
      [9],
    );
    assert.equal(roomsForSpace(ROOMS, rows).length, 3);
    assert.equal(roomsForSpace(QUIET, rows).length, 0);
  });
});

describe("findSpotNow", () => {
  it("signed out, no location, no busyness: still picks an open place", async () => {
    const result = await findSpotNow(input(), loaders());
    assert.equal(result.mode, "open");
    assert.equal(result.picks[0]!.space.slug, "quiet");
    assert.equal(result.picks[0]!.reason, "Quiet, natural light, open until 2 AM");
  });

  it("goes ahead when an optional read hangs or fails", async () => {
    const hung = await findSpotNow(input({ groupSize: "4_plus" }), loaders({ busyness: () => NEVER, roomRows: () => NEVER }));
    assert.equal(hung.mode, "open");
    const failed = await findSpotNow(
      input({ groupSize: "4_plus" }),
      loaders({
        busyness: () => Promise.reject(new Error("offline")),
        roomRows: () => Promise.reject(new Error("offline")),
        onError: () => {},
      }),
    );
    assert.equal(failed.picks.length, 3);
  });

  it("starts busyness and the room list together, and keeps to one overall budget", async () => {
    const started: string[] = [];
    let releaseBusyness: (value: null) => void = () => {};
    const result = findSpotNow(
      input({ groupSize: "2_3" }),
      loaders({
        timeoutMs: 120,
        busyness: () => {
          started.push("busyness");
          return new Promise((resolve) => {
            releaseBusyness = resolve;
          });
        },
        roomRows: async () => {
          started.push("rooms");
          return [{ buildingSlug: "shapiro", spaceId: "rooms", libcalItemId: 7, capacity: 6 }];
        },
        availability: () => NEVER,
      }),
    );
    // Both reads began before either finished.
    assert.deepEqual(started, ["busyness", "rooms"]);
    const t0 = Date.now();
    await result;
    releaseBusyness(null);
    // Busyness and LibCal both hang; the whole pick still lands within the one budget.
    assert.ok(Date.now() - t0 < 400, `took ${Date.now() - t0} ms`);
  });

  it("asks LibCal only for a group, and a free room lifts the rooms space", async () => {
    const rows: RoomRow[] = [{ buildingSlug: "shapiro", spaceId: "rooms", libcalItemId: 7, capacity: 6 }];
    const solo = loaders({ roomRows: async () => rows });
    await findSpotNow(input({ groupSize: "just_me" }), solo);
    assert.deepEqual(solo.asked, []);

    const group = loaders({
      roomRows: async () => rows,
      availability: async (slug) => {
        group.asked.push(slug);
        return { items: [{ libcalItemId: 7, booked: [] }] };
      },
    });
    const result = await findSpotNow(input({ groupSize: "4_plus" }), group);
    assert.deepEqual(group.asked, ["shapiro"]);
    assert.equal(result.picks[0]!.space.slug, "rooms");
    assert.match(result.picks[0]!.reason, /a room is free/);
  });

  it("late at night offers the soonest openings, never nothing", async () => {
    const result = await findSpotNow(
      input({
        now: LATE_NIGHT,
        hoursBySlug: new Map([
          ["quiet", DAY],
          ["loud", EARLY],
          ["rooms", DAY],
        ]),
      }),
      loaders(),
    );
    assert.equal(result.mode, "later");
    assert.equal(result.picks[0]!.space.slug, "loud");
    assert.match(result.picks[0]!.reason, /^Opens at 7 AM/);
    assert.equal(result.picks.length, 3);
  });

  it("honours Home's chips, and ignores them when they hide everything", () => {
    const quietOnly = poolFor([QUIET, LOUD], { ...EMPTY_SPACE_FILTERS, quiet: true });
    assert.deepEqual(
      quietOnly.map((space) => space.slug),
      ["quiet"],
    );
    const none = poolFor([LOUD], { ...EMPTY_SPACE_FILTERS, quiet: true });
    assert.deepEqual(
      none.map((space) => space.slug),
      ["loud"],
    );
  });

  it("is 'none' with no places", async () => {
    assert.deepEqual(await findSpotNow(input({ spaces: [] }), loaders()), { mode: "none", picks: [] });
  });
});

describe("settleWithin", () => {
  it("returns the value, or the fallback on timeout or error", async () => {
    assert.equal(await settleWithin(Promise.resolve(1), 50, 0), 1);
    assert.equal(await settleWithin(NEVER, 10, 0), 0);
    let seen: unknown = null;
    assert.equal(
      await settleWithin(Promise.reject(new Error("x")), 50, 0, (error) => {
        seen = error;
      }),
      0,
    );
    assert.ok(seen instanceof Error);
  });
});
