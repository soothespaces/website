"use client";

import type { FilterSpecification } from "maplibre-gl";
import { useEffect, useState } from "react";
import { Layer, Source, useMap } from "react-map-gl/maplibre";
import { SLOTS } from "../slots";
import type { FloorPlan } from "../use-floor-index";
import type { MapColors } from "../use-map-colors";
import { FloorBookableLayer } from "./floor-bookable";
import { FloorNoiseGlyphLayer, FloorNoiseLayer, useFloorColoring, type FloorColoring } from "./floor-noise";
import { FloorPrintersLayer } from "./floor-printers";
import { FLOOR_ROOM_LINES } from "./floor-layer-ids";
import { FloorRoomAvailability } from "./floor-room-availability";
import { FloorStaffLayer } from "./floor-staff";
import { FO_BUILDINGS_SOURCE } from "./campus-detail";
import { normalizeRoomNumber } from "./room-match";

// Selecting a building zooms the map to it, at least this far in. Floor
// plans show from here on.
export const FLOOR_PLAN_MIN_ZOOM = 17;

const EMPTY_PLAN: GeoJSON.FeatureCollection = { type: "FeatureCollection", features: [] };

// Room numbers only fit once rooms are a few pixels across.
const LABEL_MIN_ZOOM = 18;

// The campus map stops at zoom 19. Shapiro's shortest study room is about
// 25px tall there, so the glyph has to be small enough to sit under the
// room number without leaving the room.
const NOISE_GLYPH_MIN_ZOOM = 19;

// The font of the basemap's own labels. Glyphs come from the style's font
// server, which only has the fonts its style uses, and each style names
// them differently, so borrow one from a label layer that's already there.
function useLabelFont() {
  const map = useMap().current?.getMap();
  const [font, setFont] = useState<string[] | null>(null);
  useEffect(() => {
    if (!map) return;
    const update = () => {
      for (const id of map.getLayersOrder()) {
        const layer = map.getLayer(id);
        if (layer?.type !== "symbol") continue;
        const value = map.getLayoutProperty(id, "text-font");
        // Plain lists only; an expression can't be reused out of context.
        if (Array.isArray(value) && value.every((v) => typeof v === "string")) {
          setFont((current) => (current?.join() === value.join() ? current : value));
          return;
        }
      }
    };
    update();
    map.on("styledata", update);
    return () => {
      map.off("styledata", update);
    };
  }, [map]);
  return font;
}

// The plan's own spellings of the picked rooms ("204-01" for a room tagged
// 20401), matched the way normalizeRoomNumber compares them.
function drawnSpellings(planData: GeoJSON.FeatureCollection | null, rooms: readonly string[]): string[] {
  const wanted = new Set(rooms.map((room) => normalizeRoomNumber(room) ?? room.toUpperCase()));
  const drawn = new Set<string>();
  for (const feature of planData?.features ?? []) {
    const number = feature.properties?.layer === "room" ? feature.properties.roomNumber : null;
    if (typeof number !== "string") continue;
    const key = normalizeRoomNumber(number);
    if (key && wanted.has(key)) drawn.add(number);
  }
  return [...drawn];
}

function pickedFilter(drawn: readonly string[]): FilterSpecification {
  return [
    "all",
    ["==", ["get", "layer"], "room"],
    ["in", ["coalesce", ["get", "roomNumber"], ""], ["literal", [...drawn]]],
  ] as unknown as FilterSpecification;
}

/** Whether a floor's GeoJSON carries its outer wall (layer "outline"). */
export function hasOutline(planData: GeoJSON.FeatureCollection | null | undefined) {
  return planData?.features.some((feature) => feature.properties?.layer === "outline") ?? false;
}

// One floor of a building, drawn from the vector floor plan the MPrint
// pipeline made (public/floor-plans/<building>/<floor>.geojson): walls and
// structure, rooms on top, then room numbers or names when zoomed in. Sits
// in SLOTS.floorPlans, over FO's campus detail and under the basemap
// labels and the overlays.
export function FloorPlanLayers({
  plan,
  colors,
  availability = false,
  recordNumber = null,
  highlight = [],
  coloring: given,
}: {
  plan: FloorPlan | null;
  colors: MapColors;
  // Rooms map: free grey and booked red, with staff grey, noise, and stripes
  // off so those two states stay readable. Leaving the route paints the normal plan.
  availability?: boolean;
  // The footprint under this plan. Covered so the study-space color does not
  // show through courtyards and the gaps between rooms.
  recordNumber?: string | null;
  // Room numbers to pick out: the open space's tagged rooms.
  highlight?: readonly string[];
  // The plan's colors, when the caller already settled on them
  // (useSettledFloor); otherwise loaded here.
  coloring?: FloorColoring;
}) {
  const font = useLabelFont();
  const loaded = useFloorColoring(given ? null : plan);
  const coloring = given ?? loaded;
  if (!plan) return null;
  const id = `floor-plan`;
  // One wing's level shares its floor's GeoJSON with the other wing, so it
  // waits for its own features instead of drawing the whole file.
  const data = coloring.planData ?? (plan.wing ? EMPTY_PLAN : plan.geojson);
  // The floor's own outer wall, when the pipeline drew one: the plate and
  // the selection outline follow it instead of FO's footprint, which is one
  // shape for every floor.
  const outlined = hasOutline(coloring.planData);
  const picked = drawnSpellings(coloring.planData, highlight);
  return (
    <>
      {/* Not keyed by floor: a new floor's data replaces the old in place
          (setData), so its layers never come down and back up between
          floors, which flashed. */}
      <Source id={id} type="geojson" data={data}>
      {outlined ? (
        <Layer
          id="floor-plan-plate"
          type="fill"
          // No minzoom: FO's fill steps aside at every zoom, so this covers for it.
          filter={["==", ["get", "layer"], "outline"]}
          paint={{ "fill-color": colors.card, "fill-opacity": 1 }}
          beforeId={SLOTS.floorPlate}
        />
      ) : null}
      {outlined ? (
        <Layer
          id="floor-plan-outline"
          type="line"
          filter={["==", ["get", "layer"], "outline"]}
          layout={{ "line-join": "round" }}
          paint={{
            "line-color": colors.primary,
            "line-width": ["interpolate", ["linear"], ["zoom"], 14, 2, 19, 4],
          }}
          beforeId={SLOTS.overlays}
        />
      ) : null}
      <Layer
        id={`${id}-structure`}
        type="fill"
        minzoom={FLOOR_PLAN_MIN_ZOOM - 1}
        filter={["==", ["get", "layer"], "structure"]}
        paint={{ "fill-color": colors["muted-foreground"], "fill-opacity": 0.85 }}
        beforeId={SLOTS.floorPlans}
      />
      <Layer
        id={`${id}-rooms`}
        type="fill"
        minzoom={FLOOR_PLAN_MIN_ZOOM - 1}
        filter={["==", ["get", "layer"], "room"]}
        paint={{ "fill-color": colors.card, "fill-opacity": 1 }}
        beforeId={SLOTS.floorPlans}
      />
      <Layer
        id={FLOOR_ROOM_LINES}
        type="line"
        minzoom={FLOOR_PLAN_MIN_ZOOM - 1}
        filter={["==", ["get", "layer"], "room"]}
        paint={{
          "line-color": colors.foreground,
          "line-width": ["interpolate", ["linear"], ["zoom"], 16, 1, 19, 1.75],
        }}
        beforeId={SLOTS.floorPlans}
      />
      {/* Direct children of Source. A fragment would swallow the source id
          and these layers would never mount. */}
      {availability ? null : (
        <FloorStaffLayer
          colors={colors}
          minzoom={FLOOR_PLAN_MIN_ZOOM - 1}
          building={plan.building}
          floor={plan.floor}
        />
      )}
      {availability ? null : (
        <FloorNoiseLayer colors={colors} minzoom={FLOOR_PLAN_MIN_ZOOM - 1} byNoise={coloring.byNoise} />
      )}
      {availability ? null : <FloorBookableLayer minzoom={FLOOR_PLAN_MIN_ZOOM - 1} rooms={coloring.bookableRooms} />}
      {availability ? null : <FloorNoiseGlyphLayer colors={colors} minzoom={NOISE_GLYPH_MIN_ZOOM} />}
      {availability ? (
        <FloorRoomAvailability
          building={plan.building}
          floor={plan.floor}
          minzoom={FLOOR_PLAN_MIN_ZOOM - 1}
          colors={colors}
        />
      ) : null}
      {picked.length ? (
        <Layer
          id="floor-plan-picked"
          type="fill"
          filter={pickedFilter(picked)}
          // Lightened, so the room's noise color still reads under the outline.
          paint={{ "fill-color": colors.card, "fill-opacity": 0.35 }}
          beforeId={SLOTS.floorPlans}
        />
      ) : null}
      {picked.length ? (
        // A light casing under a dark line: it stands out on any noise color.
        <Layer
          id="floor-plan-picked-casing"
          type="line"
          filter={pickedFilter(picked)}
          layout={{ "line-join": "round" }}
          paint={{ "line-color": colors.card, "line-width": ["interpolate", ["linear"], ["zoom"], 16, 5, 19, 10] }}
          beforeId={SLOTS.overlays}
        />
      ) : null}
      {picked.length ? (
        <Layer
          id="floor-plan-picked-outline"
          type="line"
          filter={pickedFilter(picked)}
          layout={{ "line-join": "round" }}
          paint={{ "line-color": colors.foreground, "line-width": ["interpolate", ["linear"], ["zoom"], 16, 2.5, 19, 5] }}
          beforeId={SLOTS.overlays}
        />
      ) : null}
      {font ? (
        <Layer
          id={`${id}-labels`}
          type="symbol"
          minzoom={LABEL_MIN_ZOOM}
          filter={["all", ["==", ["get", "layer"], "room"], ["has", "roomNumber"]]}
          layout={{
            "text-field": ["coalesce", ["get", "roomName"], ["get", "roomNumber"]],
            "text-font": font,
            "text-size": ["interpolate", ["linear"], ["zoom"], LABEL_MIN_ZOOM, 10, 19, 12],
            "text-max-width": 6,
            // Labels collide, and a lower rank is placed first. Tagged and
            // bookable rooms keep their number; stairs and staff give way.
            "text-padding": 4,
            "text-allow-overlap": false,
            "symbol-sort-key": ["coalesce", ["get", "labelRank"], 3],
          }}
          // A halo wide enough to be a plate under each number, so it reads on
          // the booked hatch, the darker noise fills, and a noise glyph that
          // sits under it (QA-015, QA-023).
          paint={{
            "text-color": colors.foreground,
            "text-halo-color": colors.card,
            "text-halo-width": 2,
          }}
          beforeId={SLOTS.overlays}
        />
      ) : null}
    </Source>
      {recordNumber && !outlined ? (
        <Layer
          id="floor-plan-plate"
          type="fill"
          source={FO_BUILDINGS_SOURCE}
          minzoom={FLOOR_PLAN_MIN_ZOOM - 1}
          filter={["==", ["get", "loc_ObjectNum"], recordNumber]}
          paint={{ "fill-color": colors.card, "fill-opacity": 1 }}
          // Its own slot, just under the plan's band: the structure layer
          // may not exist yet when the plate mounts (the Source adds its
          // layers a tick later), and a missing beforeId drops the layer.
          beforeId={SLOTS.floorPlate}
        />
      ) : null}
    <FloorPrintersLayer plan={plan} rooms={coloring.rooms} />
    </>
  );
}
