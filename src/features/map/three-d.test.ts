import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_FLOORS, FLOOR_HEIGHT, earthCollar, heightsByRecord, stackFor } from "./three-d.ts";

const shapiro = [0, 1, 2, 3, 4, 5].map((floor) => ({
  level: String(floor),
  floor,
  sheets: [{ sheet: floor === 0 ? "ulib_b" : `ulib_${floor}` }],
}));

test("a stack runs from the lowest floor up to the one on screen", () => {
  const stack = stackFor(shapiro, shapiro[3]!);
  assert.deepEqual(
    stack.slabs.map((slab) => slab.level),
    ["0", "1", "2", "3"],
  );
  assert.deepEqual(
    stack.slabs.map((slab) => slab.current),
    [false, false, false, true],
  );
  assert.equal(stack.slabs[0]!.base, 0);
  assert.equal(stack.slabs[3]!.base, 3 * FLOOR_HEIGHT);
  assert.equal(stack.floorBase, 3 * FLOOR_HEIGHT);
  assert.deepEqual(stack.slabs[0]!.sheets, ["ulib_b"]);
  for (const slab of stack.slabs) assert.ok(slab.top > slab.base && slab.top < slab.base + FLOOR_HEIGHT);
});

test("the ground sits on top of the basements", () => {
  assert.equal(stackFor(shapiro, shapiro[0]!).ground, FLOOR_HEIGHT);
  // Mason Hall: a basement (-1) and a ground floor (0) are both below floor 1.
  const mason = [-1, 0, 1, 2].map((floor) => ({ level: String(floor), floor }));
  const stack = stackFor(mason, mason[0]!);
  assert.equal(stack.ground, 2 * FLOOR_HEIGHT);
  assert.deepEqual(
    stack.slabs.map((slab) => slab.level),
    ["-1"],
  );
  // No basement, no earth.
  const flat = [1, 2].map((floor) => ({ level: String(floor), floor }));
  assert.equal(stackFor(flat, flat[1]!).ground, 0);
});

test("a wing's level stacks only that wing", () => {
  const north = { code: "N" };
  const south = { code: "S" };
  const hatcher = [
    { level: "N0", floor: 0, wing: north },
    { level: "N1", floor: 1, wing: north },
    { level: "N2", floor: 2, wing: north },
    { level: "S0", floor: 0, wing: south },
    { level: "S1", floor: 1, wing: south },
    { level: "S2", floor: 2, wing: south },
    { level: "S3", floor: 3, wing: south },
  ];
  const stack = stackFor(hatcher, hatcher[2]!);
  assert.deepEqual(
    stack.slabs.map((slab) => slab.level),
    ["N0", "N1", "N2"],
  );
  assert.equal(stack.ground, FLOOR_HEIGHT);
});

test("a level that isn't in the list stacks nothing", () => {
  assert.deepEqual(stackFor(shapiro, { level: "9", floor: 9 }).slabs, []);
});

test("footprints are as tall as their floors above the ground, per wing", () => {
  const index = new Map([
    ["harold-t-and-vivian-b-shapiro-library", shapiro],
    [
      "harlan-h-hatcher-graduate-library",
      [
        { floor: 0, wing: { code: "N", record: "1000185" } },
        { floor: 5, wing: { code: "N", record: "1000185" } },
        { floor: 9, wing: { code: "S", record: "1000181" } },
      ],
    ],
    ["no-record", [{ floor: 2 }]],
  ]);
  const records: Record<string, string> = { "harold-t-and-vivian-b-shapiro-library": "1000227" };
  const heights = heightsByRecord(index, (slug) => records[slug]);
  assert.equal(heights.get("1000227"), 5 * FLOOR_HEIGHT);
  assert.equal(heights.get("1000185"), 5 * FLOOR_HEIGHT);
  assert.equal(heights.get("1000181"), 9 * FLOOR_HEIGHT);
  assert.equal(heights.size, 3);
  assert.ok(DEFAULT_FLOORS > 0);
});

test("the earth collar has a pit around the building", () => {
  const collar = earthCollar([-83.7376, 42.2751, -83.7368, 42.2761]);
  assert.equal(collar.coordinates.length, 2);
  const [outer, pit] = collar.coordinates as [number[][], number[][]];
  const west = (ring: number[][]) => Math.min(...ring.map((c) => c[0]!));
  assert.ok(west(outer) < west(pit));
  assert.ok(west(pit) < -83.7376);
});
