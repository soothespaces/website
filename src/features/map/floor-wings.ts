import { normalizeRoomNumber } from "./layers/room-match";

// Some buildings are drawn on more than one MPrint sheet per floor. Hatcher
// is the case today: MPrint draws the north wing (glibn_*) and the south
// wing (glibs_*) separately, FO keeps them as two footprints (Hatcher -
// North, 1000185, and Hatcher - South, 1000181), and each wing numbers its
// own levels. South is a stack building with more, shorter levels, so its
// level 2 is not the north wing's floor 2. The map treats each wing's level
// as its own plan ("North 2", "South 2") and draws one at a time.
//
// A wing is every sheet of a building fitted to the same footprint. Nothing
// in the pipeline output has to change for this: the index already records
// each sheet's footprint and its FO name. The floor's one GeoJSON still
// holds every sheet of that floor, and each wing's plan keeps the features
// nearest its own footprint.

export type WingGeometry =
  | { type: "Polygon"; coordinates: number[][][] }
  | { type: "MultiPolygon"; coordinates: number[][][][] };

/** One wing of a building drawn on its own sheets, such as Hatcher North. */
export type PlanWing = {
  /** Letters before the floor in a level id: "N" in "N2". */
  code: string;
  /** "North". */
  label: string;
  /** Public path of the footprint the wing's sheets were fitted to. */
  footprint: string;
  /** FO's loc_ObjectNum for that footprint, once the footprint has loaded. */
  record?: string | null;
  /** The footprint polygon, once loaded. Splits a floor's GeoJSON by wing. */
  geometry?: WingGeometry | null;
};

/** What an index record says about its wing. */
export type WingSource = {
  sheet?: string;
  buildingName?: string | null;
  footprint?: string | null;
  /** Optional explicit wing label ("North"). Wins over the derived one. */
  wing?: string | null;
};

export function wingKeyOf(record: WingSource): string {
  return record.wing?.trim() || record.footprint || record.buildingName?.trim() || "";
}

function words(value: string): string[] {
  return value
    .split(/[\s\-–—_,:·/]+/)
    .map((word) => word.trim())
    .filter(Boolean);
}

function stem(path: string): string {
  return (path.split("/").pop() ?? path).replace(/\.[a-z]+$/i, "");
}

function titleCase(value: string): string {
  return value.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

// The words after the ones every name shares: "Hatcher - North" and
// "Hatcher- South" give "North" and "South". Null when that leaves a name
// empty or two names the same.
function distinctTails(names: readonly string[]): string[] | null {
  const split = names.map(words);
  if (split.some((parts) => parts.length === 0)) return null;
  let common = 0;
  while (
    split.every((parts) => parts.length > common + 1) &&
    split.every((parts) => parts[common]!.toLowerCase() === split[0]![common]!.toLowerCase())
  ) {
    common += 1;
  }
  const tails = split.map((parts) => titleCase(parts.slice(common).join(" ")));
  if (tails.some((tail) => !tail) || new Set(tails.map((tail) => tail.toLowerCase())).size !== tails.length) return null;
  return tails;
}

function codesFor(labels: readonly string[]): string[] {
  const initials = labels.map((label) => label.replace(/[^A-Za-z]/g, "").charAt(0).toUpperCase());
  if (initials.every(Boolean) && new Set(initials).size === initials.length) return initials;
  const letters = labels.map((label) => label.replace(/[^A-Za-z]/g, "").toUpperCase());
  if (letters.every(Boolean) && new Set(letters).size === letters.length) return letters;
  return labels.map((_, index) => `W${String.fromCharCode(65 + (index % 26))}`);
}

/**
 * The wings of one building, by wing key, or null when every sheet of the
 * building was fitted to one footprint (every building but Hatcher today).
 * Labels come from the record's explicit `wing`, else from the FO names with
 * the shared words dropped, else from the footprint file names.
 */
export function deriveWings(records: readonly WingSource[]): Map<string, PlanWing> | null {
  const firstByKey = new Map<string, WingSource>();
  for (const record of records) {
    const key = wingKeyOf(record);
    if (key && !firstByKey.has(key)) firstByKey.set(key, record);
  }
  if (firstByKey.size < 2) return null;
  const keys = [...firstByKey.keys()];
  const firsts = keys.map((key) => firstByKey.get(key)!);
  const explicit = firsts.every((record) => record.wing?.trim()) ? firsts.map((record) => record.wing!.trim()) : null;
  const labels =
    (explicit && new Set(explicit.map((label) => label.toLowerCase())).size === explicit.length ? explicit : null) ??
    (firsts.every((record) => record.buildingName?.trim())
      ? distinctTails(firsts.map((record) => record.buildingName!))
      : null) ??
    (firsts.every((record) => record.footprint) ? distinctTails(firsts.map((record) => stem(record.footprint!))) : null) ??
    keys.map((_, index) => `Wing ${index + 1}`);
  const order = keys.map((key, index) => ({ key, label: labels[index]!, record: firsts[index]! }));
  order.sort((a, b) => a.label.localeCompare(b.label));
  const codes = codesFor(order.map((entry) => entry.label));
  return new Map(
    order.map((entry, index) => [
      entry.key,
      { code: codes[index]!, label: entry.label, footprint: entry.record.footprint ?? "" },
    ]),
  );
}

/** "N2" for Hatcher North floor 2, "2" for a building with one wing. */
export function levelId(floor: number, wing?: Pick<PlanWing, "code"> | null): string {
  return wing ? `${wing.code}${floor}` : String(floor);
}

/** "North 2", or "Floor 2" for a building with one wing. */
export function levelLabel(plan: { floor: number; wing?: Pick<PlanWing, "label"> | null }): string {
  return plan.wing ? `${plan.wing.label} ${plan.floor}` : `Floor ${plan.floor}`;
}

// ---- Which wing a feature belongs to --------------------------------------

type Geometry = { type?: string; coordinates?: unknown } | null | undefined;

function outerRings(geometry: Geometry): number[][][] {
  if (!geometry?.coordinates) return [];
  if (geometry.type === "Polygon") return [(geometry.coordinates as number[][][])[0] ?? []];
  if (geometry.type === "MultiPolygon") return (geometry.coordinates as number[][][][]).map((polygon) => polygon[0] ?? []);
  return [];
}

/** Mean of the outer rings' vertices: cheap, and inside the wing for every Hatcher feature. */
export function featureCenter(geometry: Geometry): [number, number] | null {
  let x = 0;
  let y = 0;
  let count = 0;
  for (const ring of outerRings(geometry)) {
    for (const point of ring) {
      if (typeof point[0] !== "number" || typeof point[1] !== "number") continue;
      x += point[0];
      y += point[1];
      count += 1;
    }
  }
  return count ? [x / count, y / count] : null;
}

function inRing(x: number, y: number, ring: readonly number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!;
    const [xj, yj] = ring[j]!;
    if (yi! > y !== yj! > y && x < ((xj! - xi!) * (y - yi!)) / (yj! - yi!) + xi!) inside = !inside;
  }
  return inside;
}

function polygonsOf(geometry: WingGeometry): number[][][][] {
  return geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
}

// Distance in degrees of latitude (longitude scaled by cos(latitude)), 0 inside.
function distanceTo(point: [number, number], geometry: WingGeometry): number {
  const [x, y] = point;
  const polygons = polygonsOf(geometry);
  if (polygons.some((rings) => rings[0] && inRing(x, y, rings[0]) && !rings.slice(1).some((hole) => inRing(x, y, hole)))) {
    return 0;
  }
  const scale = Math.cos((y * Math.PI) / 180);
  let best = Infinity;
  for (const rings of polygons) {
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        const [ax, ay] = ring[i - 1]!;
        const [bx, by] = ring[i]!;
        const dx = (bx! - ax!) * scale;
        const dy = by! - ay!;
        const px = (x - ax!) * scale;
        const py = y - ay!;
        const length = dx * dx + dy * dy;
        const t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
        best = Math.min(best, Math.hypot(px - t * dx, py - t * dy));
      }
    }
  }
  return best;
}

/** The code of the wing whose footprint is nearest the point (0 inside it). */
export function nearestWing(point: [number, number], wings: readonly PlanWing[]): string | null {
  let best: string | null = null;
  let bestDistance = Infinity;
  for (const wing of wings) {
    if (!wing.geometry) continue;
    const distance = distanceTo(point, wing.geometry);
    if (distance < bestDistance) {
      best = wing.code;
      bestDistance = distance;
    }
  }
  return best;
}

/** True once every wing's footprint has loaded, so a floor can be split. */
export function canSplit(wings: readonly PlanWing[] | null | undefined): boolean {
  return Boolean(wings && wings.length > 1 && wings.every((wing) => wing.geometry));
}

/**
 * The features of one wing's level, out of the floor's GeoJSON that holds
 * every wing. A plan without a wing keeps them all. If the footprints have
 * not loaded, nothing is returned rather than both wings at once.
 */
export function featuresForLevel<T extends { geometry?: Geometry }>(
  features: readonly T[],
  plan: { wing?: PlanWing | null; wings?: readonly PlanWing[] | null },
): T[] {
  if (!plan.wing) return [...features];
  if (!canSplit(plan.wings)) return [];
  const code = plan.wing.code;
  return features.filter((feature) => {
    const center = featureCenter(feature.geometry);
    return center != null && nearestWing(center, plan.wings!) === code;
  });
}

/** Normalized room numbers drawn on one level. */
export function roomsOnLevel(
  features: readonly { properties?: Record<string, unknown> | null; geometry?: Geometry }[],
): Set<string> {
  const rooms = new Set<string>();
  for (const feature of features) {
    if (feature.properties?.layer !== "room") continue;
    const key = normalizeRoomNumber(typeof feature.properties.roomNumber === "string" ? feature.properties.roomNumber : null);
    if (key) rooms.add(key);
  }
  return rooms;
}

// ---- Which level to show --------------------------------------------------

export type LevelPlan = { floor: number; level: string; wing?: PlanWing | null };

/**
 * What asks for a level: a floor number (space_locations, bookable rooms,
 * printers and photos all store one), and hints for the wing: a wing code
 * or label, room numbers that should be on it, or the FO record that was
 * clicked.
 */
export type LevelRequest = {
  floor: number | null;
  wing?: string | null;
  rooms?: readonly string[] | null;
  record?: string | null;
};

export function plansOnFloor<P extends LevelPlan>(plans: readonly P[], floor: number | null): P[] {
  return floor == null ? [] : plans.filter((plan) => plan.floor === floor);
}

/** True when the floor has more than one wing, so the wing has to be chosen. */
export function needsWing(plans: readonly LevelPlan[], request: LevelRequest | null): boolean {
  if (!request || request.floor == null || request.wing) return false;
  return plansOnFloor(plans, request.floor).length > 1;
}

function wingMatches(wing: PlanWing | null | undefined, value: string): boolean {
  if (!wing) return false;
  const wanted = value.trim().toLowerCase();
  return wing.code.toLowerCase() === wanted || wing.label.toLowerCase() === wanted;
}

/**
 * The plan to draw for a request, or null when the floor has no plan. With
 * several wings on the floor: the named wing, then the wing that draws the
 * most of the requested rooms (`roomsByLevel`, from the floor's GeoJSON),
 * then the clicked footprint's wing, then the first.
 */
export function pickLevel<P extends LevelPlan>(
  plans: readonly P[],
  request: LevelRequest,
  roomsByLevel?: ReadonlyMap<string, ReadonlySet<string>> | null,
): P | null {
  const candidates = plansOnFloor(plans, request.floor);
  if (candidates.length <= 1) return candidates[0] ?? null;
  if (request.wing) {
    const named = candidates.find((plan) => wingMatches(plan.wing, request.wing!));
    if (named) return named;
  }
  const rooms = (request.rooms ?? []).flatMap((room) => normalizeRoomNumber(room) ?? []);
  if (rooms.length && roomsByLevel) {
    let best: P | null = null;
    let bestCount = 0;
    for (const plan of candidates) {
      const drawn = roomsByLevel.get(plan.level);
      const count = drawn ? rooms.filter((room) => drawn.has(room)).length : 0;
      if (count > bestCount) {
        best = plan;
        bestCount = count;
      }
    }
    if (best) return best;
  }
  if (request.record) {
    const clicked = candidates.find((plan) => plan.wing?.record === request.record);
    if (clicked) return clicked;
  }
  return candidates[0]!;
}

/** The one wing a name mentions ("Hatcher South Open Carrels" is South), else null. */
export function wingInName(name: string | null | undefined, wings: readonly PlanWing[] | null | undefined): string | null {
  if (!name || !wings?.length) return null;
  const said = new Set(words(name).map((word) => word.toLowerCase()));
  const named = wings.filter((wing) => said.has(wing.label.toLowerCase()));
  return named.length === 1 ? named[0]!.code : null;
}

/** The level a building opens on: the clicked wing's lowest, else the building's first. */
export function defaultLevel<P extends LevelPlan>(plans: readonly P[], record?: string | null): P | null {
  if (record) {
    const clicked = plans.find((plan) => plan.wing?.record === record);
    if (clicked) return clicked;
  }
  return plans[0] ?? null;
}
