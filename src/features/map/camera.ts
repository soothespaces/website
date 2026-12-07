import { LngLatBounds, type LngLatBoundsLike, type LngLatLike, type Map as MapLibreMap } from "maplibre-gl";

// Camera moves go through MapLibre's own fitting and easing (cameraForBounds,
// fitBounds, flyTo with an offset). Padding is passed per move and never
// set on the map: a padding left on the transform is added again to every
// later fit and shifts the center of every later move, which is what made
// the camera land off target.

export type Padding = { top: number; right: number; bottom: number; left: number };

const NO_PADDING: Padding = { top: 0, right: 0, bottom: 0, left: 0 };

/** Clear padding an older move may have left on the map. */
export function clearMapPadding(map: MapLibreMap) {
  const current = map.getPadding();
  if (current.top || current.right || current.bottom || current.left) map.setPadding(NO_PADDING);
}

/**
 * Fit bounds in the padded part of the screen, keeping the current bearing
 * and (unless given) pitch. `minZoom` keeps a small building from opening
 * so far out its floor plan doesn't draw.
 */
export function frameBounds(
  map: MapLibreMap,
  bounds: LngLatBoundsLike,
  {
    padding,
    maxZoom,
    minZoom = 0,
    pitch,
    duration,
  }: { padding: Padding; maxZoom: number; minZoom?: number; pitch?: number; duration: number },
) {
  clearMapPadding(map);
  const bearing = map.getBearing();
  const camera = map.cameraForBounds(bounds, { padding, maxZoom, bearing });
  if (!camera) return;
  const zoom = camera.zoom ?? map.getZoom();
  if (zoom >= minZoom) {
    map.fitBounds(bounds, { padding, maxZoom, bearing, pitch: pitch ?? map.getPitch(), duration, essential: true });
    return;
  }
  // Too big to fit at minZoom. cameraForBounds' center has the padding shift
  // baked in at its own zoom, which would be wrong at minZoom, so center the
  // bounds and let flyTo's offset place them in the padded area.
  const [[west, south], [east, north]] = toArrayBounds(bounds);
  map.flyTo({
    center: [(west + east) / 2, (south + north) / 2],
    zoom: minZoom,
    offset: [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2],
    bearing,
    pitch: pitch ?? map.getPitch(),
    duration,
    essential: true,
  });
}

/** Center a point in the padded part of the screen, at least `minZoom` in. */
export function framePoint(
  map: MapLibreMap,
  center: LngLatLike,
  { padding, minZoom, pitch, duration }: { padding: Padding; minZoom: number; pitch?: number; duration: number },
) {
  clearMapPadding(map);
  map.flyTo({
    center,
    zoom: Math.max(map.getZoom(), minZoom),
    // Shift the target into the middle of the unpadded area.
    offset: [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2],
    pitch: pitch ?? map.getPitch(),
    duration,
    essential: true,
  });
}

/** [west, south, east, north] to MapLibre's [[w, s], [e, n]]. */
export function toLngLatBounds([west, south, east, north]: [number, number, number, number]): [
  [number, number],
  [number, number],
] {
  return [
    [west, south],
    [east, north],
  ];
}

function toArrayBounds(bounds: LngLatBoundsLike): [[number, number], [number, number]] {
  const b = LngLatBounds.convert(bounds);
  return [
    [b.getWest(), b.getSouth()],
    [b.getEast(), b.getNorth()],
  ];
}
