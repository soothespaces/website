"use client";

import type { ExpressionSpecification, FilterSpecification } from "maplibre-gl";
import { useMemo } from "react";
import { Layer } from "react-map-gl/maplibre";
import { SLOTS } from "../slots";
import { DEFAULT_FLOORS, FLOOR_HEIGHT, heightsByRecord } from "../three-d";
import type { FloorPlan } from "../use-floor-index";
import type { MapColors } from "../use-map-colors";
import { FO_BUILDINGS_SOURCE } from "./campus-detail";
import { UNDERGROUND_FOOTPRINT_TYPES, studyCountsByRecord, studyStep } from "./study-building-counts";

// Extrusions go at the top of the floor band: over the flat study colors
// and floor plans they replace, under the basemap's labels. The open
// building's own stack is deck.gl (floor-stack-3d.tsx).
const BEFORE = SLOTS.floorPlans;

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
