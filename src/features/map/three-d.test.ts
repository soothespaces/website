import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_FLOORS, FLOOR_HEIGHT, heightsByRecord, stackFor } from "./three-d.ts";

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
  // The basement is under the street; floor 1 is at it.
  assert.equal(stack.slabs[0]!.base, -FLOOR_HEIGHT);
  assert.equal(stack.slabs[1]!.base, 0);
  assert.equal(stack.slabs[3]!.base, 2 * FLOOR_HEIGHT);
  assert.equal(stack.floorBase, 2 * FLOOR_HEIGHT);
  assert.deepEqual(stack.slabs[0]!.sheets, ["ulib_b"]);
  for (const slab of stack.slabs) assert.ok(slab.top > slab.base && slab.top < slab.base + FLOOR_HEIGHT);
});

test("basements go below the street", () => {
  assert.equal(stackFor(shapiro, shapiro[0]!).floorBase, -FLOOR_HEIGHT);
  // Mason Hall: a basement (-1) and a ground floor (0) are both below floor 1.
  const mason = [-1, 0, 1, 2].map((floor) => ({ level: String(floor), floor }));
  const stack = stackFor(mason, mason[0]!);
  assert.equal(stack.floorBase, -2 * FLOOR_HEIGHT);
  assert.deepEqual(
    stack.slabs.map((slab) => slab.level),
    ["-1"],
  );
  assert.equal(stackFor(mason, mason[2]!).floorBase, 0);
  // No basement: the lowest floor is at the street.
  const flat = [1, 2].map((floor) => ({ level: String(floor), floor }));
  assert.equal(stackFor(flat, flat[0]!).floorBase, 0);
  assert.equal(stackFor(flat, flat[1]!).floorBase, FLOOR_HEIGHT);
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
  assert.equal(stack.floorBase, FLOOR_HEIGHT);
});

test("floors keep their height when the floors under them aren't drawn", () => {
  // Michigan Union: floors 2-4 aren't placed yet.
  const union = [-1, 0, 1, 5, 6, 7].map((floor) => ({ level: String(floor), floor }));
  const stack = stackFor(union, union[3]!);
  assert.equal(stack.floorBase, 4 * FLOOR_HEIGHT);
  assert.deepEqual(
    stack.slabs.map((slab) => slab.base),
    [-2, -1, 0, 4].map((n) => n * FLOOR_HEIGHT),
  );
  // Weill Hall starts at floor 3.
  const weill = [3, 4, 5].map((floor) => ({ level: String(floor), floor }));
  assert.equal(stackFor(weill, weill[0]!).floorBase, 2 * FLOOR_HEIGHT);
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
