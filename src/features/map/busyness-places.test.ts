import assert from "node:assert/strict";
import test from "node:test";
import { CAMPUS_BOUNDS } from "./config.ts";
import { BUSYNESS_PLACES, isBusynessPlace, matchBusynessPlaces, venueLabel } from "./busyness-places.ts";

const [west, south, east, north] = CAMPUS_BOUNDS;

test("every busyness place is a pin inside the map, with nothing else claimed", () => {
  const slugs = new Set<string>();
  for (const place of BUSYNESS_PLACES) {
    assert.equal(slugs.has(place.slug), false, place.slug);
    slugs.add(place.slug);
    assert.ok(place.lng > west && place.lng < east, place.slug);
    assert.ok(place.lat > south && place.lat < north, place.slug);
    assert.ok(place.address.includes("Ann Arbor"), place.slug);
    assert.ok(place.venue === "library" || place.venue === "cafe");
    assert.equal("noise" in place, false);
    assert.equal("hours" in place, false);
    assert.equal("features" in place, false);
  }
  assert.equal(BUSYNESS_PLACES.length, 21);
  assert.equal(isBusynessPlace("aadl-downtown"), true);
  assert.equal(isBusynessPlace("harold-t-and-vivian-b-shapiro-library"), false);
});

test("the bounds reach past the old campus box for outlying branches and cafes", () => {
  const malletts = BUSYNESS_PLACES.find((place) => place.slug === "aadl-malletts-creek");
  const zeeb = BUSYNESS_PLACES.find((place) => place.slug === "starbucks-zeeb");
  const east = BUSYNESS_PLACES.find((place) => place.slug === "starbucks-washtenaw-east");
  assert.ok(malletts && malletts.lat < 42.248);
  assert.ok(zeeb && zeeb.lng < -83.785);
  assert.ok(east && east.lng > -83.678);
});

test("search finds a cafe by street and does not list them when the query is empty", () => {
  assert.deepEqual(matchBusynessPlaces("  "), []);
  assert.deepEqual(
    matchBusynessPlaces("zeeb").map((place) => place.slug),
    ["starbucks-zeeb"],
  );
  assert.equal(venueLabel("library"), "Public library");
  assert.equal(venueLabel("cafe"), "Cafe");
});
