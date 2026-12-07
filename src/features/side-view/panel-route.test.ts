import assert from "node:assert/strict";
import test from "node:test";
import {
  backRoute,
  panelHref,
  panelSearchForStack,
  replaceTop,
  parsePanelRoute,
  planPush,
  pushRoute,
  reconcileStack,
  resetRoute,
  samePanelRoute,
  serializePanelRoute,
  stackForRoute,
  type PanelRoute,
} from "./panel-route.ts";

const samples: PanelRoute[] = [
  { kind: "home" },
  { kind: "building", slug: "shapiro", recordNumber: "100", name: "Shapiro Library" },
  { kind: "building", slug: null, recordNumber: "100", name: "Some hall" },
  { kind: "hours", slug: "shapiro" },
  { kind: "hours", slug: "shapiro", focus: "chart" },
  { kind: "spaces", slug: "shapiro" },
  { kind: "rooms", slug: "shapiro" },
  { kind: "rooms", slug: "shapiro", roomId: "2124" },
  { kind: "rooms-map", slug: "shapiro", floor: 2, roomId: "220" },
  { kind: "rooms-map", slug: "shapiro", floor: 0 },
  { kind: "rooms-map", slug: "hatcher", floor: 3, wing: "S", roomId: "3010" },
  { kind: "photos", slug: "shapiro", spaceId: "reading-room" },
  { kind: "photos", slug: "shapiro" },
  { kind: "space", id: "reading-room" },
  { kind: "preferences" },
  { kind: "my-spots" },
];

test("panel routes round-trip through the URL and keep unrelated params", () => {
  for (const route of samples) {
    const params = serializePanelRoute(route, new URLSearchParams("people=2-3"));
    assert.equal(params.get("people"), "2-3", panelHref("/map", route, new URLSearchParams()));
    const parsed = parsePanelRoute(params);
    assert.equal(samePanelRoute(parsed, route), true, JSON.stringify(route));
    if (route.kind === "building" && route.name && parsed.kind === "building") {
      assert.equal(parsed.name, route.slug ? undefined : route.name);
    }
  }
});

test("space filters stay while the spaces screen is in the stack and leave with it", () => {
  const current = new URLSearchParams("panel=spaces&b=shapiro&f=quiet&people=just-me");
  const building = { kind: "building" as const, slug: "shapiro" };
  const spaces = { kind: "spaces" as const, slug: "shapiro" };
  assert.equal(panelSearchForStack([building, spaces], current).get("f"), "quiet");
  assert.equal(
    panelSearchForStack([building, spaces, { kind: "space", id: "reading-room" }], current).get("f"),
    "quiet",
  );
  const left = panelSearchForStack([{ kind: "building", slug: "hatcher" }], current);
  assert.equal(left.get("f"), null);
  assert.equal(left.get("people"), "just-me");
});

test("the hours link matches the shared-link shape", () => {
  const href = panelHref("/map", { kind: "hours", slug: "shapiro" }, new URLSearchParams("people=solo"));
  assert.equal(href, "/map?people=solo&panel=hours&b=shapiro");
});

test("a bad panel value is home, and a rooms map without a floor opens rooms", () => {
  assert.deepEqual(parsePanelRoute(new URLSearchParams("panel=nope")), { kind: "home" });
  assert.deepEqual(parsePanelRoute(new URLSearchParams()), { kind: "home" });
  assert.deepEqual(parsePanelRoute(new URLSearchParams("panel=hours")), { kind: "home" });
  assert.deepEqual(parsePanelRoute(new URLSearchParams("panel=rooms-map&b=shapiro&floor=two")), {
    kind: "rooms",
    slug: "shapiro",
  });
});

test("a rooms map names a wing's level with wing=, accepts floor=S3, and old links stay valid", () => {
  const hatcher = "harlan-h-hatcher-graduate-library";
  assert.equal(
    panelHref("/map", { kind: "rooms-map", slug: hatcher, floor: 3, wing: "S" }, new URLSearchParams()),
    `/map?panel=rooms-map&b=${hatcher}&floor=3&wing=S`,
  );
  assert.deepEqual(parsePanelRoute(new URLSearchParams(`panel=rooms-map&b=${hatcher}&floor=3`)), {
    kind: "rooms-map",
    slug: hatcher,
    floor: 3,
  });
  assert.deepEqual(parsePanelRoute(new URLSearchParams(`panel=rooms-map&b=${hatcher}&floor=s3&room=3010`)), {
    kind: "rooms-map",
    slug: hatcher,
    floor: 3,
    wing: "S",
    roomId: "3010",
  });
  assert.deepEqual(parsePanelRoute(new URLSearchParams(`panel=rooms-map&b=${hatcher}&floor=2&wing=n`)), {
    kind: "rooms-map",
    slug: hatcher,
    floor: 2,
    wing: "N",
  });
  // A wing that isn't letters is dropped, not the floor.
  assert.deepEqual(parsePanelRoute(new URLSearchParams(`panel=rooms-map&b=${hatcher}&floor=2&wing=2`)), {
    kind: "rooms-map",
    slug: hatcher,
    floor: 2,
  });
  assert.equal(
    samePanelRoute({ kind: "rooms-map", slug: hatcher, floor: 2, wing: "N" }, { kind: "rooms-map", slug: hatcher, floor: 2, wing: "S" }),
    false,
  );
});

test("deep links grow the parents Back walks through", () => {
  assert.deepEqual(
    stackForRoute({ kind: "hours", slug: "shapiro" }).map((route) => route.kind),
    ["building", "hours"],
  );
  assert.deepEqual(
    stackForRoute({ kind: "rooms-map", slug: "shapiro", floor: 3 }).map((route) => route.kind),
    ["building", "rooms", "rooms-map"],
  );
  assert.deepEqual(
    stackForRoute({ kind: "photos", slug: "shapiro", spaceId: "reading-room" }).map((route) => route.kind),
    ["building", "space", "photos"],
  );
  assert.deepEqual(stackForRoute({ kind: "preferences" }).map((route) => route.kind), ["home", "preferences"]);
  assert.deepEqual(stackForRoute({ kind: "space", id: "reading-room" }), [{ kind: "space", id: "reading-room" }]);
});

test("push then back returns to the building, and a map reset does not", () => {
  const building: PanelRoute = { kind: "building", slug: "shapiro", name: "Shapiro Library" };
  const hours: PanelRoute = { kind: "hours", slug: "shapiro" };
  const opened = pushRoute([building], hours);
  assert.deepEqual(opened, [building, hours]);
  assert.deepEqual(backRoute(opened), [building]);
  assert.equal(pushRoute(opened, hours), opened);

  const reset = resetRoute({ kind: "building", slug: "ugli" });
  assert.deepEqual(reset, [{ kind: "building", slug: "ugli" }]);
  assert.deepEqual(reconcileStack(opened, building), [building]);
  assert.deepEqual(reconcileStack(opened, { kind: "space", id: "reading-room" }), [
    { kind: "space", id: "reading-room" },
  ]);
});

test("pushing a screen already in the stack pops back to it", () => {
  const building: PanelRoute = { kind: "building", slug: "shapiro", name: "Shapiro Library" };
  const space: PanelRoute = { kind: "space", id: "reading-room" };
  const stack = [building, space];
  assert.deepEqual(pushRoute(stack, building), [building]);
  assert.deepEqual(planPush(stack, building, 1), { type: "back", steps: 1, stack: [building] });
  assert.deepEqual(planPush(stack, building, 0), { type: "replace", stack: [building] });
  assert.deepEqual(planPush(stack, { kind: "hours", slug: "shapiro" }, 1).type, "push");
  assert.equal(planPush(stack, space, 1).type, "none");
});

test("a rooms map link keeps the floor and room", () => {
  const href = panelHref(
    "/map",
    { kind: "rooms-map", slug: "shapiro-library", floor: 2, roomId: "2124" },
    new URLSearchParams(),
  );
  assert.equal(href, "/map?panel=rooms-map&b=shapiro-library&floor=2&room=2124");
});

test("replacing the rooms map keeps the room list under it", () => {
  const rooms: PanelRoute = { kind: "rooms", slug: "shapiro" };
  const map: PanelRoute = { kind: "rooms-map", slug: "shapiro", floor: 2 };
  const stack = [rooms, map];
  const next = replaceTop(stack, { kind: "rooms-map", slug: "shapiro", floor: 2, roomId: "2124" });
  assert.deepEqual(next, [rooms, { kind: "rooms-map", slug: "shapiro", floor: 2, roomId: "2124" }]);
  assert.deepEqual(backRoute(next), [rooms]);
  assert.equal(replaceTop(next, next[1]!), next);
});

test("filling in a building's record number does not make it a new route", () => {
  const before: PanelRoute = { kind: "building", slug: "shapiro" };
  const after: PanelRoute = { kind: "building", slug: "shapiro", recordNumber: "100", name: "Shapiro Library" };
  const stack = [before];
  assert.equal(samePanelRoute(before, after), true);
  assert.equal(pushRoute(stack, after), stack);
});
