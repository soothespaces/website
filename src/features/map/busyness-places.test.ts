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
  assert.equal(BUSYNESS_PLACES.length, 15);
  assert.equal(BUSYNESS_PLACES.filter((place) => place.venue === "cafe").length, 10);
  assert.equal(isBusynessPlace("aadl-downtown"), true);
  assert.equal(isBusynessPlace("harold-t-and-vivian-b-shapiro-library"), false);
  for (const slug of [
    "starbucks-zeeb",
    "starbucks-waters",
    "starbucks-washtenaw",
    "starbucks-washtenaw-east",
    "starbucks-ann-arbor-saline",
    "sweetwaters-westgate",
  ]) {
    assert.equal(isBusynessPlace(slug), false, slug);
  }
});

test("cafes stay in downtown or on the Plymouth Road edge of North Campus", () => {
  const downtown = { lat: 42.2807, lng: -83.748 };
  const northCampus = { lat: 42.291, lng: -83.716 };
  for (const place of BUSYNESS_PLACES.filter((entry) => entry.venue === "cafe")) {
    const nearest = Math.min(km(place, downtown), km(place, northCampus));
    assert.ok(nearest < 2.6, `${place.slug} is ${nearest.toFixed(2)} km out`);
  }
  const plymouth = BUSYNESS_PLACES.filter((place) => place.slug.endsWith("plymouth"));
  assert.deepEqual(
    plymouth.map((place) => place.slug).sort(),
    ["starbucks-plymouth", "sweetwaters-plymouth"],
  );
});

test("the bounds still cover Malletts Creek without the far cafes", () => {
  const malletts = BUSYNESS_PLACES.find((place) => place.slug === "aadl-malletts-creek");
  assert.ok(malletts && malletts.lat < 42.248);
  assert.ok(malletts.lat > south);
  assert.ok(west > -83.85, "the map no longer reaches Zeeb Road");
  assert.ok(east < -83.67, "the map no longer reaches east Washtenaw");
});

test("search finds a cafe by street and does not list them when the query is empty", () => {
  assert.deepEqual(matchBusynessPlaces("  "), []);
  assert.deepEqual(matchBusynessPlaces("zeeb"), []);
  assert.deepEqual(
    matchBusynessPlaces("plymouth").map((place) => place.slug).sort(),
    ["starbucks-plymouth", "sweetwaters-plymouth"],
  );
  assert.equal(venueLabel("library"), "Public library");
  assert.equal(venueLabel("cafe"), "Cafe");
});

function km(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const dLat = ((a.lat - b.lat) * Math.PI) / 180;
  const dLng = ((a.lng - b.lng) * Math.PI) / 180;
  const lat = ((a.lat + b.lat) * Math.PI) / 360;
  const x = dLng * Math.cos(lat) * 6371;
  const y = dLat * 6371;
  return Math.hypot(x, y);
}
