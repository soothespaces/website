import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CLOSING_SOON_MINUTES,
  findSpots,
  spotReason,
  walkMinutes,
  type SpotCandidate,
  type SpotOpenState,
} from "./find-spot.ts";
import type { RankableSpace } from "./types.ts";

const OPEN_LATE: SpotOpenState = { kind: "open", minutesLeft: 300, label: "Open until 2 AM" };
const OPEN_24: SpotOpenState = { kind: "open", minutesLeft: null, label: "Open 24 hours" };

function space(id: string, extra: Partial<RankableSpace> = {}): RankableSpace {
  return { id, name: id, buildingId: extra.buildingId ?? id, ...extra };
}

function candidate(
  id: string,
  open: SpotOpenState,
  extra: Partial<Omit<SpotCandidate<RankableSpace>, "space" | "open">> & { space?: Partial<RankableSpace> } = {},
): SpotCandidate<RankableSpace> {
  const { space: fields, ...rest } = extra;
  return { space: space(id, fields), open, buildingKey: fields?.buildingId ?? id, ...rest };
}

const ids = (result: { picks: { space: { id: string } }[] }) => result.picks.map((pick) => pick.space.id);

describe("findSpots: open now", () => {
  it("only picks open places while any are open", () => {
    const result = findSpots([
      candidate("closed-quiet", { kind: "closed", minutesUntilOpen: 60, opensAt: "8 AM" }, { space: { noise: "quiet" } }),
      candidate("unknown", { kind: "unknown" }, { space: { noise: "quiet" } }),
      candidate("open-loud", OPEN_LATE, { space: { noise: "loud" } }),
    ]);
    assert.equal(result.mode, "open");
    assert.deepEqual(ids(result), ["open-loud"]);
  });

  it("matches saved preferences through the shared ranking", () => {
    const result = findSpots(
      [
        candidate("bright-loud", OPEN_LATE, { space: { noise: "loud", brightness: "bright" } }),
        candidate("dim-quiet", OPEN_LATE, { space: { noise: "quiet", brightness: "dim" } }),
      ],
      { preferences: { noise: "quiet", brightness: "dim" } },
    );
    assert.equal(ids(result)[0], "dim-quiet");
    assert.match(result.picks[0]!.reason, /^Quiet, soft lighting/);
  });

  it("works with no preferences, no location and no busyness (signed out)", () => {
    const result = findSpots([
      candidate("talky", OPEN_LATE, { space: { noise: "conversational" } }),
      candidate("quiet", OPEN_LATE, { space: { noise: "quiet" } }),
    ]);
    // Solo by default, so a quiet room fits better.
    assert.deepEqual(ids(result), ["quiet", "talky"]);
    assert.equal(result.picks[0]!.reason, "Quiet, open until 2 AM");
  });

  it("ranks a place closing within half an hour below one with time left, and says so", () => {
    const result = findSpots([
      candidate("closing", { kind: "open", minutesLeft: 20, label: "Open until 11 PM" }, { space: { noise: "quiet" } }),
      candidate("later", OPEN_LATE, { space: { noise: "low_noise" } }),
    ]);
    assert.deepEqual(ids(result), ["later", "closing"]);
    assert.equal(result.picks[1]!.closingSoon, true);
    assert.match(result.picks[1]!.reason, /closes in 20 min$/);
    assert.ok(20 <= CLOSING_SOON_MINUTES);
  });

  it("never leads with a place closing within half an hour while another is open, whatever the fit", () => {
    const result = findSpots(
      [
        candidate("perfect-but-closing", { kind: "open", minutesLeft: 25, label: "Open until 11 PM" }, {
          walkMeters: 0,
          busyness: 0,
          space: { noise: "quiet", brightness: "dim", daylight: "bright_daylight", amenities: { outlets: true } },
        }),
        candidate("plain-far", OPEN_LATE, { walkMeters: 3000, busyness: 100, space: { noise: "loud" } }),
        candidate("plain-near", OPEN_LATE, { walkMeters: 2000, space: { noise: "loud" } }),
      ],
      { preferences: { noise: ["quiet"], brightness: "dim", daylight: "bright_daylight", niceToHave: ["outlets"] } },
    );
    assert.equal(result.mode, "open");
    assert.deepEqual(ids(result), ["plain-near", "plain-far", "perfect-but-closing"]);
    assert.deepEqual(
      result.picks.map((pick) => pick.closingSoon),
      [false, false, true],
    );
  });

  it("leads with a closing-soon place only when nothing else is open", () => {
    const result = findSpots([
      candidate("closing", { kind: "open", minutesLeft: 25, label: "Open until 11 PM" }),
      candidate("shut", { kind: "closed", minutesUntilOpen: 600, opensAt: "8 AM" }),
    ]);
    assert.deepEqual(ids(result), ["closing"]);
    assert.equal(result.picks[0]!.closingSoon, true);
  });

  it("leaves out a place closing in minutes while others are open", () => {
    const result = findSpots([
      candidate("closing", { kind: "open", minutesLeft: 5, label: "Open until 11 PM" }),
      candidate("open", OPEN_24),
    ]);
    assert.deepEqual(ids(result), ["open"]);
  });

  it("prefers the nearer place when everything else is equal, and shows the walk", () => {
    const result = findSpots([
      candidate("far", OPEN_LATE, { walkMeters: 1600 }),
      candidate("near", OPEN_LATE, { walkMeters: 300 }),
    ]);
    assert.deepEqual(ids(result), ["near", "far"]);
    assert.equal(result.picks[0]!.reason, "4 min walk, open until 2 AM");
  });

  it("prefers lower typical busyness", () => {
    const result = findSpots([
      candidate("packed", OPEN_LATE, { busyness: 95 }),
      candidate("calm", OPEN_LATE, { busyness: 10 }),
    ]);
    assert.deepEqual(ids(result), ["calm", "packed"]);
    assert.match(result.picks[0]!.reason, /usually not busy now/i);
  });

  it("ignores missing data instead of punishing it", () => {
    const known = candidate("known", OPEN_LATE, { busyness: 50, walkMeters: null });
    const missing = candidate("missing", OPEN_LATE, { busyness: null, walkMeters: null, freeRooms: null });
    const result = findSpots([known, missing]);
    assert.equal(result.picks[0]!.score, result.picks[1]!.score);
  });

  it("prefers a free room for a group, and doesn't care about rooms when solo", () => {
    const booked = candidate("booked", OPEN_LATE, { freeRooms: 0, space: { bookable: true, maxGroupSize: 6 } });
    const free = candidate("free", OPEN_LATE, { freeRooms: 2, space: { bookable: true, maxGroupSize: 6 } });
    const group = findSpots([booked, free], { groupSize: "4_plus" });
    assert.deepEqual(ids(group), ["free", "booked"]);
    assert.match(group.picks[0]!.reason, /2 rooms free/i);
    assert.match(group.picks[1]!.reason, /rooms booked now/i);

    const solo = findSpots([booked, free], { groupSize: "just_me" });
    assert.equal(solo.picks[0]!.score, solo.picks[1]!.score);
    assert.doesNotMatch(solo.picks[0]!.reason, /room/);
  });

  it("spreads picks across buildings while there's a choice", () => {
    const result = findSpots(
      [
        candidate("a1", OPEN_LATE, { walkMeters: 10, space: { buildingId: "a" } }),
        candidate("a2", OPEN_LATE, { walkMeters: 11, space: { buildingId: "a" } }),
        candidate("a3", OPEN_LATE, { walkMeters: 12, space: { buildingId: "a" } }),
        candidate("b1", OPEN_LATE, { walkMeters: 900, space: { buildingId: "b" } }),
      ],
      {},
      { limit: 3 },
    );
    assert.deepEqual(ids(result), ["a1", "a2", "b1"]);
  });

  it("returns up to four picks by default for Try another", () => {
    const many = Array.from({ length: 9 }, (_, index) => candidate(`s${index}`, OPEN_LATE));
    assert.equal(findSpots(many).picks.length, 4);
  });
});

describe("findSpots: nothing open (late night)", () => {
  it("offers the places that open soonest, best fit first, with when they open", () => {
    const result = findSpots(
      [
        candidate("nine-quiet", { kind: "closed", minutesUntilOpen: 480, opensAt: "9 AM" }, { space: { noise: "quiet" } }),
        candidate("seven-loud", { kind: "closed", minutesUntilOpen: 360, opensAt: "7 AM" }, { space: { noise: "loud" } }),
        candidate("seven-quiet", { kind: "closed", minutesUntilOpen: 360, opensAt: "7 AM" }, { space: { noise: "quiet" } }),
        candidate("monday", { kind: "closed", minutesUntilOpen: 3000, opensAt: "Mon at 8 AM" }, { space: { noise: "quiet" } }),
      ],
      { preferences: { noise: ["quiet"] } },
    );
    assert.equal(result.mode, "later");
    // Earliest opening first; the two 7 AM places by fit.
    assert.deepEqual(ids(result), ["seven-quiet", "seven-loud", "nine-quiet", "monday"]);
    assert.equal(result.picks[0]!.reason, "Opens at 7 AM, quiet");
  });

  it("leads with the earliest opening even when a later one fits better", () => {
    const result = findSpots(
      [
        candidate("eight-perfect", { kind: "closed", minutesUntilOpen: 400, opensAt: "8 AM" }, {
          walkMeters: 0,
          space: { noise: "quiet", brightness: "dim" },
        }),
        candidate("seven-plain", { kind: "closed", minutesUntilOpen: 340, opensAt: "7 AM" }, { space: { noise: "loud" } }),
      ],
      { preferences: { noise: ["quiet"], brightness: "dim" } },
    );
    assert.deepEqual(ids(result), ["seven-plain", "eight-perfect"]);
  });

  it("says tomorrow, or the day, for an opening after midnight", () => {
    const tomorrow = findSpots([candidate("a", { kind: "closed", minutesUntilOpen: 540, opensAt: "tomorrow at 8 AM" })]);
    assert.equal(tomorrow.picks[0]!.reason, "Opens tomorrow at 8 AM");
    const monday = findSpots([candidate("a", { kind: "closed", minutesUntilOpen: 3000, opensAt: "Mon at 9 AM" })]);
    assert.equal(monday.picks[0]!.reason, "Opens Mon at 9 AM");
  });

  it("never returns an empty answer while there are places", () => {
    const noOpening = findSpots([candidate("shut", { kind: "closed", minutesUntilOpen: null, opensAt: null })]);
    assert.equal(noOpening.mode, "later");
    assert.equal(noOpening.picks.length, 1);

    const unlisted = findSpots([candidate("mystery", { kind: "unknown" }, { space: { noise: "quiet" } })]);
    assert.equal(unlisted.mode, "unlisted");
    assert.equal(unlisted.picks[0]!.reason, "Quiet, hours not listed");

    const onlyClosingNow = findSpots([candidate("last-call", { kind: "open", minutesLeft: 5, label: null })]);
    assert.equal(onlyClosingNow.mode, "open");
    assert.match(onlyClosingNow.picks[0]!.reason, /closes in 5 min/i);
  });

  it("is 'none' only when there are no places at all", () => {
    assert.deepEqual(findSpots([]), { mode: "none", picks: [] });
  });

  it("ignores busyness and rooms for places that are closed now", () => {
    const result = findSpots(
      [
        candidate("a", { kind: "closed", minutesUntilOpen: 60, opensAt: "8 AM" }, { busyness: 100, freeRooms: 0 }),
        candidate("b", { kind: "closed", minutesUntilOpen: 60, opensAt: "8 AM" }, { busyness: 0, freeRooms: 3 }),
      ],
      { groupSize: "2_3" },
    );
    assert.equal(result.picks[0]!.score, result.picks[1]!.score);
    assert.doesNotMatch(result.picks[0]!.reason, /busy|room/);
  });
});

describe("spotReason", () => {
  it("reads like the board: noise, light, walk, hours", () => {
    const reason = spotReason(
      candidate("x", OPEN_LATE, { walkMeters: 320, space: { noise: "quiet", daylight: "bright_daylight" } }),
      [],
      "just_me",
      "open",
    );
    assert.equal(reason, "Quiet, natural light, 4 min walk, open until 2 AM");
  });

  it("keeps to five parts and always keeps the walk and the hours", () => {
    const reason = spotReason(
      candidate("x", OPEN_LATE, {
        walkMeters: 800,
        busyness: 5,
        freeRooms: 1,
        space: { noise: "quiet", daylight: "bright_daylight" },
      }),
      ["outlets", "whiteboard"],
      "2_3",
      "open",
    );
    const parts = reason.split(", ");
    assert.equal(parts.length, 5);
    assert.equal(parts.at(-2), "10 min walk");
    assert.equal(parts.at(-1), "open until 2 AM");
    assert.ok(parts.includes("a room is free"));
  });

  it("names a louder level only when it was asked for, or for a group", () => {
    const talky = candidate("x", OPEN_LATE, { space: { noise: "conversational" } });
    assert.equal(spotReason(talky, [], "just_me", "open"), "Open until 2 AM");
    assert.equal(spotReason(talky, ["conversational"], "just_me", "open"), "OK to talk, open until 2 AM");
    assert.equal(spotReason(talky, [], "2_3", "open"), "OK to talk, open until 2 AM");
  });

  it("puts a free room early for a group", () => {
    const reason = spotReason(
      candidate("x", OPEN_LATE, { freeRooms: 1, space: { noise: "conversational", daylight: "bright_daylight" } }),
      [],
      "4_plus",
      "open",
    );
    assert.equal(reason, "OK to talk, a room is free, natural light, open until 2 AM");
  });

  it("falls back to a plain line when nothing is known", () => {
    assert.equal(spotReason(candidate("x", { kind: "closed", minutesUntilOpen: null, opensAt: null }), [], null, "later"), "A good place to study");
  });
});

describe("walkMinutes", () => {
  it("rounds at about 80 m a minute, at least one minute", () => {
    assert.equal(walkMinutes(10), 1);
    assert.equal(walkMinutes(320), 4);
    assert.equal(walkMinutes(null), null);
    assert.equal(walkMinutes(Number.NaN), null);
  });
});
