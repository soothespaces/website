"use client";

import type { ExpressionSpecification, FilterSpecification } from "maplibre-gl";
import { useEffect, useMemo, useState } from "react";
import { Layer, Source } from "react-map-gl/maplibre";
import { SLOTS } from "../slots";
import {
  DEFAULT_FLOORS,
  FLOOR_HEIGHT,
  WALL_HEIGHT,
  boundsOf,
  earthCollar,
  heightsByRecord,
  stackFor,
} from "../three-d";
import type { FloorPlan } from "../use-floor-index";
import type { MapColors } from "../use-map-colors";
import { FO_BUILDINGS_SOURCE } from "./campus-detail";
import { NOISE_TOKEN, useFloorColoring } from "./floor-noise";
import { NOISE_LEVELS } from "./floor-noise-rooms";
import { UNDERGROUND_FOOTPRINT_TYPES, studyCountsByRecord, studyStep } from "./study-building-counts";

// Extrusions go at the top of the floor band: over the flat study colors
// and floor plans they replace, under the basemap's labels.
const BEFORE = SLOTS.floorPlans;

// Every drawn floor's outer wall (scripts/mprint/pipeline.py writes it).
const OUTLINES_URL = "/floor-plans/outlines.geojson";

type OutlineFeature = GeoJSON.Feature<GeoJSON.Polygon | GeoJSON.MultiPolygon, { sheet: string; floor: number; building: string }>;

let outlines: Promise<OutlineFeature[]> | null = null;

function loadOutlines() {
  outlines ??= fetch(OUTLINES_URL)
    .then((response) => (response.ok ? response.json() : { features: [] }))
    .then((json: { features?: OutlineFeature[] }) => json.features ?? [])
    .catch(() => {
      outlines = null;
      return [];
    });
  return outlines;
}

function useOutlines(building: string | null) {
  const [all, setAll] = useState<OutlineFeature[] | null>(null);
  useEffect(() => {
    if (!building) return;
    let cancelled = false;
    void loadOutlines().then((features) => {
      if (!cancelled) setAll(features);
    });
    return () => {
      cancelled = true;
    };
  }, [building]);
  return useMemo(() => (all && building ? all.filter((f) => f.properties.building === building) : []), [all, building]);
}

const footprints = new Map<string, Promise<GeoJSON.Geometry[]>>();

function loadFootprint(path: string) {
  let pending = footprints.get(path);
  if (!pending) {
    pending = fetch(path)
      .then((response) => (response.ok ? response.json() : null))
      .then((json: { geometry?: GeoJSON.Geometry } | null) => (json?.geometry ? [json.geometry] : []))
      .catch(() => {
        footprints.delete(path);
        return [];
      });
    footprints.set(path, pending);
  }
  return pending;
}

const NO_GEOMETRY: GeoJSON.Geometry[] = [];

function useFittedFootprint(plan: FloorPlan) {
  // A wing's footprint is already loaded; otherwise the index record names it.
  const wing = plan.wing?.geometry ?? null;
  const path = wing ? null : ((plan as { footprint?: string }).footprint ?? null);
  const [loaded, setLoaded] = useState<{ path: string; geometry: GeoJSON.Geometry[] } | null>(null);
  useEffect(() => {
    if (!path) return;
    let cancelled = false;
    void loadFootprint(path).then((geometry) => {
      if (!cancelled) setLoaded({ path, geometry });
    });
    return () => {
      cancelled = true;
    };
  }, [path]);
  return useMemo(() => {
    if (wing) return [wing as GeoJSON.Geometry];
    return loaded && loaded.path === path ? loaded.geometry : NO_GEOMETRY;
  }, [wing, loaded, path]);
}

const aboveGround: ExpressionSpecification = [
  "!",
  ["in", ["get", "Building_Type"], ["literal", [...UNDERGROUND_FOOTPRINT_TYPES]]],
];

/**
 * Every FO footprint, extruded. Buildings with floor plans are as tall as
 * their floors; the rest get DEFAULT_FLOORS. Study buildings keep their
 * study color. `hidden` are the footprints the open building's stack of
 * floors replaces.
 */
export function ThreeDBuildings({
  floorPlans,
  buildingsBySlug,
  spaces,
  colors,
  hidden,
  capped = null,
}: {
  floorPlans: ReadonlyMap<string, readonly FloorPlan[]>;
  buildingsBySlug: ReadonlyMap<string, { recordNumber: string | null; records?: readonly string[] }>;
  spaces: readonly { building: { slug: string } | null }[];
  colors: MapColors;
  hidden: readonly string[];
  // The open building's other wings (Hatcher), cut at the open floor like
  // its stack, so a taller wing doesn't hide the floor.
  capped?: { records: readonly string[]; height: number } | null;
}) {
  const heights = useMemo(() => {
    const byRecord = heightsByRecord(floorPlans, (slug) => buildingsBySlug.get(slug)?.recordNumber);
    for (const record of capped?.records ?? []) {
      byRecord.set(record, Math.min(byRecord.get(record) ?? Infinity, capped!.height));
    }
    return byRecord;
  }, [floorPlans, buildingsBySlug, capped]);
  const counts = useMemo(() => studyCountsByRecord(spaces, buildingsBySlug), [spaces, buildingsBySlug]);

  const height: unknown[] = ["match", ["get", "loc_ObjectNum"]];
  for (const [record, meters] of heights) height.push(record, meters);
  const fallback = DEFAULT_FLOORS * FLOOR_HEIGHT;
  const heightExpression = (height.length > 2 ? [...height, fallback] : fallback) as ExpressionSpecification;

  const color: unknown[] = ["match", ["get", "loc_ObjectNum"]];
  for (const [record, count] of counts) {
    const step = studyStep(count);
    if (step) color.push(record, colors[step]);
  }
  const plain = colors.card;
  const colorExpression = (color.length > 2 ? [...color, plain] : plain) as ExpressionSpecification;

  const filter = (
    hidden.length
      ? ["all", aboveGround, ["!", ["in", ["get", "loc_ObjectNum"], ["literal", [...hidden]]]]]
      : aboveGround
  ) as FilterSpecification;

  return (
    <Layer
      id="buildings-3d"
      type="fill-extrusion"
      source={FO_BUILDINGS_SOURCE}
      filter={filter}
      paint={{
        "fill-extrusion-color": colorExpression,
        "fill-extrusion-height": heightExpression,
        "fill-extrusion-base": 0,
        "fill-extrusion-opacity": 0.92,
        "fill-extrusion-vertical-gradient": true,
      }}
      beforeId={BEFORE}
    />
  );
}

/**
 * The open building as a layered cake: a slab per floor, each in the shape
 * of that floor's own plan, up to the floor on screen, which is drawn on
 * top with its rooms in their noise colors and its walls standing up. A
 * building with basements stands in a cut-away block of earth, so the
 * floors below the ground sit below its surface.
 */
export function FloorStack3D({
  plan,
  plans,
  colors,
}: {
  plan: FloorPlan;
  plans: readonly FloorPlan[];
  colors: MapColors;
}) {
  const coloring = useFloorColoring(plan);
  const outlineFeatures = useOutlines(plan.building);
  const stack = useMemo(() => stackFor(plans, plan), [plans, plan]);

  // The footprint the sheets were fitted to, for a floor with no outline of
  // its own yet: whole, unlike the tiled pieces the map's FO source holds.
  const fallback = useFittedFootprint(plan);

  const slabs = useMemo<GeoJSON.FeatureCollection>(() => {
    const features: GeoJSON.Feature[] = [];
    for (const slab of stack.slabs) {
      const own = outlineFeatures.filter((f) => slab.sheets.includes(f.properties.sheet)).map((f) => f.geometry);
      const shapes = own.length ? own : fallback;
      // The open floor is a thin plate under its rooms; the rest are whole layers.
      const top = slab.current ? slab.base + 0.3 : slab.top;
      for (const geometry of shapes) {
        features.push({
          type: "Feature",
          properties: { base: slab.base, top, below: slab.floor < 1, current: slab.current },
          geometry,
        });
      }
    }
    return { type: "FeatureCollection", features };
  }, [stack, outlineFeatures, fallback]);

  const bounds = useMemo(() => boundsOf(slabs.features.map((f) => f.geometry)), [slabs]);
  const earth = useMemo<GeoJSON.FeatureCollection>(
    () => ({
      type: "FeatureCollection",
      features: stack.ground > 0 && bounds ? [{ type: "Feature", properties: {}, geometry: earthCollar(bounds) }] : [],
    }),
    [stack.ground, bounds],
  );

  // A match's labels must be unique, so a room keeps the first level it's in.
  const roomColor: unknown[] = ["match", ["coalesce", ["get", "roomNumber"], ""]];
  const colored = new Set<string>();
  for (const level of NOISE_LEVELS) {
    const rooms = coloring.byNoise[level].filter((room) => !colored.has(room));
    for (const room of rooms) colored.add(room);
    if (rooms.length) roomColor.push(rooms, colors[NOISE_TOKEN[level]]);
  }
  const roomColorExpression = (roomColor.length > 2 ? [...roomColor, colors.card] : colors.card) as ExpressionSpecification;

  const floorBase = stack.floorBase + 0.3;
  // One wing's level shares its GeoJSON with the other wing; wait for its own features.
  const planData = coloring.planData ?? (plan.wing ? null : plan.geojson);

  return (
    <>
      <Source id="floor-3d-slabs" type="geojson" data={slabs}>
        <Layer
          id="floor-3d-slabs"
          type="fill-extrusion"
          paint={{
            "fill-extrusion-color": [
              "case",
              ["get", "current"],
              colors.card,
              ["get", "below"],
              colors["muted-foreground"],
              colors.card,
            ],
            "fill-extrusion-base": ["get", "base"],
            "fill-extrusion-height": ["get", "top"],
            "fill-extrusion-opacity": 0.95,
          }}
          beforeId={BEFORE}
        />
      </Source>
      <Source id="floor-3d-earth" type="geojson" data={earth}>
        <Layer
          id="floor-3d-earth"
          type="fill-extrusion"
          paint={{
            "fill-extrusion-color": EARTH,
            "fill-extrusion-base": 0,
            "fill-extrusion-height": stack.ground,
            "fill-extrusion-opacity": 0.45,
          }}
          beforeId={BEFORE}
        />
      </Source>
      {planData ? (
        <Source key={plan.geojson} id="floor-3d-plan" type="geojson" data={planData}>
          <Layer
            id="floor-3d-rooms"
            type="fill-extrusion"
            filter={["==", ["get", "layer"], "room"]}
            paint={{
              "fill-extrusion-color": roomColorExpression,
              "fill-extrusion-base": floorBase,
              "fill-extrusion-height": floorBase + 0.15,
              "fill-extrusion-opacity": 1,
            }}
            beforeId={BEFORE}
          />
          <Layer
            id="floor-3d-walls"
            type="fill-extrusion"
            filter={["==", ["get", "layer"], "structure"]}
            paint={{
              "fill-extrusion-color": colors["muted-foreground"],
              "fill-extrusion-base": floorBase,
              "fill-extrusion-height": floorBase + WALL_HEIGHT,
              "fill-extrusion-opacity": 1,
            }}
            beforeId={BEFORE}
          />
        </Source>
      ) : null}
    </>
  );
}

// Soil, the same in either theme.
const EARTH = "#8a6a4f";
