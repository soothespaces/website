"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ExpressionSpecification, FilterSpecification } from "maplibre-gl";
import { Layer, useMap } from "react-map-gl/maplibre";
import type { MapColors } from "../use-map-colors";
import { SLOTS } from "../slots";
import { FO_BUILDINGS_SOURCE } from "./campus-detail";
import { NOT_STUDY_PATTERN, notStudyCrossImage } from "./not-study-pattern";
import {
  notStudyFilter,
  notStudyRecords,
  studyColorExpression,
  studyCountsByRecord,
  studyFilter,
  type StudyStep,
} from "./study-building-counts";

// Same zoom the campus building footprints appear. No max zoom: the floor
// plan is drawn above this, so zooming into a floor covers it instead of
// the color popping off.

function useNotStudyCross(foreground: string) {
  const map = useMap().current?.getMap();
  const painted = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!map || !foreground.startsWith("#")) return;
    const add = () => {
      if (painted.current === foreground && map.hasImage(NOT_STUDY_PATTERN)) {
        const current = map.getImage(NOT_STUDY_PATTERN);
        if ((current?.data?.width ?? 0) >= 8) {
          setReady(true);
          return;
        }
      }
      if (map.hasImage(NOT_STUDY_PATTERN)) map.removeImage(NOT_STUDY_PATTERN);
      map.addImage(NOT_STUDY_PATTERN, notStudyCrossImage(foreground));
      painted.current = foreground;
      setReady(true);
    };
    add();
    map.on("styleimagemissing", add);
    map.on("styledata", add);
    return () => {
      map.off("styleimagemissing", add);
      map.off("styledata", add);
    };
  }, [map, foreground]);
  return ready;
}

// Buildings with listed study spaces are colored by how many they have.
// A cross is for hospitals, athletic buildings, and parking structures,
// including the ones the campus map labels PARK that are missing from the
// buildings table. Classroom buildings stay unmarked.
export function StudyBuildingLayers({
  spaces,
  buildingsBySlug,
  colors,
  show,
  hiddenRecords = [],
}: {
  spaces: readonly { building: { slug: string } | null }[];
  buildingsBySlug: ReadonlyMap<string, { recordNumber: string | null; category: string | null }>;
  colors: MapColors;
  show: boolean;
  // Footprints the open floor's own outline (or the 3D stack) stands in for.
  hiddenRecords?: readonly string[];
}) {
  const ready = useNotStudyCross(colors.foreground);
  const counts = useMemo(() => studyCountsByRecord(spaces, buildingsBySlug), [spaces, buildingsBySlug]);
  const records = useMemo(
    () => [...counts.keys()].filter((record) => !hiddenRecords.includes(record)),
    [counts, hiddenRecords],
  );
  const crossed = useMemo(() => notStudyRecords(buildingsBySlug, counts), [buildingsBySlug, counts]);
  const color = studyColorExpression(counts, {
    "study-1": colors["study-1"],
    "study-2": colors["study-2"],
    "study-5": colors["study-5"],
    "study-10": colors["study-10"],
  });
  if (!show || !ready || !color) return null;
  return (
    <>
      <Layer
        id="study-buildings"
        type="fill"
        source={FO_BUILDINGS_SOURCE}
        minzoom={12}
        filter={studyFilter(records) as unknown as FilterSpecification}
        paint={{ "fill-color": color as unknown as ExpressionSpecification, "fill-opacity": 0.9 }}
        beforeId={SLOTS.buildingColors}
      />
      {/* The lighter steps are close to a plain footprint, a lawn, or a
          sidewalk (about 1:1), so the edge in the text color is what marks a
          study building at 3:1 or better. */}
      <Layer
        id="study-buildings-outline"
        type="line"
        source={FO_BUILDINGS_SOURCE}
        minzoom={12}
        filter={studyFilter(records) as unknown as FilterSpecification}
        layout={{ "line-join": "round" }}
        paint={{ "line-color": colors.foreground, "line-width": 1.5 }}
        beforeId={SLOTS.buildingColors}
      />
      <Layer
        id="not-study-buildings"
        type="fill"
        source={FO_BUILDINGS_SOURCE}
        minzoom={12}
        filter={
          notStudyFilter(
            [...counts.keys()],
            crossed.filter((record) => !hiddenRecords.includes(record)),
          ) as unknown as FilterSpecification
        }
        paint={{ "fill-pattern": NOT_STUDY_PATTERN }}
        beforeId={SLOTS.buildingColors}
      />
    </>
  );
}

export type { StudyStep };
