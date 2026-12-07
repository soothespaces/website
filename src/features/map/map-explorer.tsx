"use client";

import type { Map as MapLibreMap, MapMouseEvent } from "maplibre-gl";
import dynamic from "next/dynamic";
import { frameBounds, framePoint, revealBounds, toLngLatBounds } from "./camera";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { Popup, useMap } from "react-map-gl/maplibre";
import { useMediaQuery } from "@/lib/use-media-query";
// The in-app Reduce motion setting (data-motion) as well as the device's (QA-014).
import { prefersReducedMotion } from "@/lib/settings/use-reduced-motion";
import { useResolvedTheme } from "@/lib/use-resolved-theme";
import { CurbRampLayer, ENTRANCES_LAYER, EntranceLayer } from "./layers/accessibility";
import { BUILDINGS_HIT_LAYER, BuildingLayers } from "./layers/buildings";
import { CampusDetailLayers, FO_BUILDINGS_SOURCE } from "./layers/campus-detail";
import { FloorLegend } from "./floor-legend";
import { StudyLegend } from "./study-legend";
import { StudyBuildingLayers } from "./layers/study-buildings";
import { FLOOR_PRINTERS_LAYER } from "./layers/floor-printer-points";
import { FLOOR_PLAN_MIN_ZOOM, FloorPlanLayers, hasOutline } from "./layers/floor-plans";
import { useFloorColoring, useSettledFloor } from "./layers/floor-noise";
import { ThreeDBuildings } from "./layers/three-d";
import { MapFloorPicker } from "./map-floor-picker";
import { boundsOf, stackFor } from "./three-d";
import { ROOM_AVAILABILITY_HIT_LAYER, RoomAvailabilityPin } from "./layers/floor-room-availability";
import { normalizeRoomNumber, propertyRoomNumber } from "./layers/room-match";
import { entranceFloorName as floorName } from "@/features/side-view/building/copy";
import { useRoomsData } from "@/features/side-view/rooms-map/rooms-data";
import { SpacePins } from "./layers/space-pins";
import { LayersPanel } from "./layers-panel";
import { MarkerFocusGuard } from "./marker-focus-guard";
import { WIDE_QUERY } from "./map-layout-config";
import { recordsOf } from "./building-records";
import { type CameraRequest, useMapState, useSelectedBuilding } from "./map-state";
import { useMapColors } from "./use-map-colors";
import type { Entrance, SpaceSpot } from "./use-map-data";

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const NO_RECORDS: readonly string[] = [];

// deck.gl only loads once 3D is on.
const FloorStack3D = dynamic(() => import("./layers/floor-stack-3d"), { ssr: false });

// The part of the map a camera move frames: on phones the selection sheet
// covers the bottom of the map.
function cameraPadding(map: MapLibreMap, wide: boolean) {
  return wide
    ? { top: 40, left: 40, right: 40, bottom: 40 }
    : { top: 72, left: 24, right: 24, bottom: map.getContainer().clientHeight * 0.45 };
}

// How far, in pixels, a click can land from a door and still pick it.
const TAP_SLOP = 10;

// The campus map's contents: FO's campus detail, accessible entrances and
// curb ramps, clickable buildings, study-space pins, floor plans and the
// layers panel. What's selected lives in useMapState(), shared with the
// side panel. Render inside <CampusMap> and <MapStateProvider>.
export function MapExplorer() {
  const theme = useResolvedTheme();
  const colors = useMapColors();
  const wide = useMediaQuery(WIDE_QUERY);
  const {
    data,
    selection,
    select,
    clear,
    camera,
    entrance,
    setEntrance,
    layers,
    setLayers,
    threeD,
    highlight,
    floorPlans,
    plan: statePlan,
    showWing,
    route,
    setRoomsMap,
  } = useMapState();
  const roomData = useRoomsData();
  const { entrances, spots, buildings, buildingsBySlug, spaces, error } = data;
  const map = useMap().current?.getMap();
  const selectedBuilding = useSelectedBuilding();

  const entrancesById = useMemo(() => new Map(entrances.map((e) => [e.id, e])), [entrances]);

  // Move the camera when something asks for a selection to be shown: a
  // click on the map, a pin, or a search result.
  // The last request the camera carried out. The opening request is rebuilt
  // whenever more data loads; acting on each copy pulled the map back to the
  // building while someone was dragging it.
  const handledCamera = useRef<number | null>(null);
  // Set when someone moves the map themselves, so a late automatic move
  // (picked rooms whose floor loads after) doesn't yank it away.
  const userMovedAt = useRef(0);
  useEffect(() => {
    if (!map) return;
    const mark = (event: { originalEvent?: unknown }) => {
      if (event.originalEvent) userMovedAt.current = Date.now();
    };
    map.on("movestart", mark);
    map.on("zoomstart", mark);
    map.on("rotatestart", mark);
    map.on("pitchstart", mark);
    return () => {
      map.off("movestart", mark);
      map.off("zoomstart", mark);
      map.off("rotatestart", mark);
      map.off("pitchstart", mark);
    };
  }, [map]);

  // The latest data, for a request that waits for the map to load.
  const latest = useRef({ buildingsBySlug, spaces, wide });
  useEffect(() => {
    latest.current = { buildingsBySlug, spaces, wide };
  });

  // Carry out a camera request. False when there's nothing to aim at yet
  // (the footprints or the building row haven't loaded), so it's retried.
  const showRequest = useCallback(
    (request: CameraRequest): boolean => {
      if (!map || request.awaitingBounds) return false;
      const { buildingsBySlug: bySlug, spaces: allSpaces, wide: isWide } = latest.current;
      const duration = prefersReducedMotion() ? 0 : 600;
      const padding = cameraPadding(map, isWide);
      const target = request.selection;
      if (target.kind === "building") {
        const ours = target.slug ? bySlug.get(target.slug) : undefined;
        const records = [...new Set([...(target.recordNumber ? [target.recordNumber] : []), ...recordsOf(ours)])];
        let bounds = request.bounds ?? null;
        if (!bounds && records.length && map.getSource(FO_BUILDINGS_SOURCE)) {
          // The footprint can be split across tiles, so take every piece, and
          // every footprint of a building FO draws as several (Hatcher's wings).
          const pieces = map.querySourceFeatures(FO_BUILDINGS_SOURCE, {
            filter: ["in", ["get", "loc_ObjectNum"], ["literal", records]],
          });
          const found = boundsOf(pieces.map((piece) => piece.geometry));
          bounds = found ? toLngLatBounds(found) : null;
        }
        if (bounds && (request.key === 0 || request.bounds)) {
          // A shared link (the map starts on all of campus), or the rooms
          // map, which frames its floor.
          frameBounds(map, bounds, { padding, maxZoom: 18.5, minZoom: FLOOR_PLAN_MIN_ZOOM, duration });
          return true;
        }
        if (bounds) {
          // A click or a search: the least move that shows the building,
          // zooming in only as far as its floor plan needs to draw.
          revealBounds(map, bounds, { padding, minZoom: FLOOR_PLAN_MIN_ZOOM - 1, duration });
          return true;
        }
        // No footprint to fit (none, or FO's data is in and doesn't have it):
        // the building's point.
        const footprintsIn = Boolean(map.getSource(FO_BUILDINGS_SOURCE)) && map.isSourceLoaded(FO_BUILDINGS_SOURCE);
        if (ours?.lng != null && ours.lat != null && (!records.length || footprintsIn)) {
          framePoint(map, [ours.lng, ours.lat], { padding, minZoom: FLOOR_PLAN_MIN_ZOOM, duration });
          return true;
        }
        return false;
      }
      const space = allSpaces.find((s) => s.slug === target.slug);
      const lng = space?.lng ?? space?.building?.lng;
      const lat = space?.lat ?? space?.building?.lat;
      if (lng == null || lat == null) return false;
      framePoint(map, [lng, lat], { padding, minZoom: FLOOR_PLAN_MIN_ZOOM, duration });
      return true;
    },
    [map],
  );

  // A request that couldn't run yet, retried as the map and data load.
  const pendingCamera = useRef<CameraRequest | null>(null);
  const pendingSince = useRef(0);
  useEffect(() => {
    if (!map || !camera) return;
    if (handledCamera.current === camera.key) return;
    // Someone already moved the map; the link's opening move is moot.
    if (camera.key === 0 && userMovedAt.current) return;
    if (showRequest(camera)) {
      handledCamera.current = camera.key;
      pendingCamera.current = null;
    } else {
      pendingCamera.current = camera;
      pendingSince.current = Date.now();
    }
    // Only a new request moves the camera, not new data or a resize.
  }, [map, camera, showRequest]);
  useEffect(() => {
    if (!map) return;
    const retry = () => {
      const request = pendingCamera.current;
      if (!request || handledCamera.current === request.key) return;
      if (request.key === 0 ? userMovedAt.current : userMovedAt.current > pendingSince.current) {
        pendingCamera.current = null;
        return;
      }
      if (showRequest(request)) {
        handledCamera.current = request.key;
        pendingCamera.current = null;
      }
    };
    map.on("idle", retry);
    return () => {
      map.off("idle", retry);
    };
  }, [map, showRequest]);

  // A click picks the entrance or building under the pointer, or clears the
  // selection on empty ground. Space pins handle their own clicks.
  useEffect(() => {
    if (!map) return;

    function onClick(event: MapMouseEvent) {
      if (!map) return;
      // A room on the rooms map selects that room. Other taps stay on this
      // route so the drawer does not close.
      if (route.kind === "rooms-map") {
        if (map.getLayer(ROOM_AVAILABILITY_HIT_LAYER)) {
          const [roomHit] = map.queryRenderedFeatures(event.point, { layers: [ROOM_AVAILABILITY_HIT_LAYER] });
          const roomId = normalizeRoomNumber(propertyRoomNumber(roomHit?.properties?.roomNumber));
          if (roomId) setRoomsMap({ roomId });
        }
        return;
      }
      // Printer markers handle their own popup. A click there must not clear
      // the building, or the floor plan (and the marker) would disappear.
      if (map.getLayer(FLOOR_PRINTERS_LAYER)) {
        const printers = map.queryRenderedFeatures(event.point, { layers: [FLOOR_PRINTERS_LAYER] });
        if (printers.length) return;
      }
      // Doors are small, so a click within a fingertip of one counts.
      const { x, y } = event.point;
      const [door] = map.getLayer(ENTRANCES_LAYER)
        ? map.queryRenderedFeatures(
            [
              [x - TAP_SLOP, y - TAP_SLOP],
              [x + TAP_SLOP, y + TAP_SLOP],
            ],
            { layers: [ENTRANCES_LAYER] },
          )
        : [];
      const [hit] = door
        ? [door]
        : map.getLayer(BUILDINGS_HIT_LAYER)
          ? map.queryRenderedFeatures(event.point, { layers: [BUILDINGS_HIT_LAYER] })
          : [];
      if (hit?.layer.id === ENTRANCES_LAYER) {
        setEntrance(entrancesById.get(hit.properties.id) ?? null);
      } else if (hit?.layer.id === BUILDINGS_HIT_LAYER && hit.properties.loc_ObjectNum) {
        const recordNumber: string = hit.properties.loc_ObjectNum;
        // Includes the wings of a building FO splits (Hatcher North is
        // 1000185, our Hatcher row is 1000181; see building-records.ts).
        const ours = buildings.get(recordNumber);
        select(
          {
            kind: "building",
            recordNumber,
            slug: ours?.slug ?? null,
            name: ours?.name ?? hit.properties.ObjectName ?? "Building",
          },
          { replace: true },
        );
        if (ours) showWing(ours.slug, recordNumber);
      } else {
        setEntrance(null);
        clear();
      }
    }

    // Pointer cursor over anything clickable.
    const pointer = () => (map.getCanvas().style.cursor = "pointer");
    const grab = () => (map.getCanvas().style.cursor = "");

    const pointerLayers = [ENTRANCES_LAYER, BUILDINGS_HIT_LAYER].filter((id) => map.getLayer(id));
    if (route.kind === "rooms-map" && map.getLayer(ROOM_AVAILABILITY_HIT_LAYER)) {
      pointerLayers.unshift(ROOM_AVAILABILITY_HIT_LAYER);
    }

    map.on("click", onClick);
    for (const layer of pointerLayers) {
      map.on("mouseenter", layer, pointer);
      map.on("mouseleave", layer, grab);
    }
    return () => {
      map.off("click", onClick);
      for (const layer of pointerLayers) {
        map.off("mouseenter", layer, pointer);
        map.off("mouseleave", layer, grab);
      }
    };
  }, [map, entrancesById, buildings, select, showWing, clear, setEntrance, route.kind, setRoomsMap, roomData.loaded, roomData.rooms.length]);

  // Escape closes the entrance popup.
  useEffect(() => {
    if (!entrance) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setEntrance(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [entrance, setEntrance]);

  function onSelectSpot(spot: SpaceSpot) {
    if (spot.key.startsWith("space:")) {
      select({ kind: "space", slug: spot.spaces[0].slug }, { replace: true });
      return;
    }
    const slug = spot.key.slice("building:".length);
    const ours = buildingsBySlug.get(slug);
    select({ kind: "building", slug, recordNumber: ours?.recordNumber ?? null, name: spot.name }, { replace: true });
  }

  const selectedSpace = selection?.kind === "space" ? spaces.find((s) => s.slug === selection.slug) : undefined;
  const selectedSpotKey = selectedSpace
    ? selectedSpace.lat != null && selectedSpace.lng != null
      ? `space:${selectedSpace.slug}`
      : `building:${selectedSpace.building?.slug}`
    : selectedBuilding?.slug
      ? `building:${selectedBuilding.slug}`
      : null;

  // Every footprint of the selected building: Hatcher outlines both wings.
  const selectedRecords = selectedBuilding
    ? [
        ...new Set([
          ...(selectedBuilding.recordNumber ? [selectedBuilding.recordNumber] : []),
          ...recordsOf(selectedBuilding.slug ? buildingsBySlug.get(selectedBuilding.slug) : null),
        ]),
      ]
    : [];
  const outlinedRecords = selectedRecords.length
    ? selectedRecords
    : entrance?.building_record_number
      ? [entrance.building_record_number]
      : [];
  const requested = statePlan && statePlan.building === selectedBuilding?.slug ? statePlan : null;
  // What's drawn: the asked-for floor once it has loaded, the last one until
  // then, so nothing flashes on a click or a floor change.
  const settled = useSettledFloor(requested);
  // The rooms map draws free and booked from its own data, not the noise
  // colors useSettledFloor waits for, so it shows its floor straight away.
  const roomsMap = route.kind === "rooms-map";
  const plan = (roomsMap ? requested : settled.plan) ?? undefined;
  const planData = roomsMap ? null : settled.coloring.planData;
  // The rooms map's own plan data (cached; FloorPlanLayers loads it), so
  // its outline replaces FO's there too.
  const roomsMapData = useFloorColoring(roomsMap ? requested : null).planData;
  // The plate covers the footprint under the plan: one wing's, when the plan
  // is one wing's level, so the other wing keeps its study color.
  const plate = plan ? (plan.wing ? (plan.wing.record ?? null) : (selectedBuilding?.recordNumber ?? null)) : null;
  // The footprints the plan covers: one wing's, or every footprint of the building.
  const planRecords = plan ? (plan.wing ? (plan.wing.record ? [plan.wing.record] : []) : selectedRecords) : [];
  const outlined = hasOutline(roomsMap ? roomsMapData : planData);
  // The rooms the open space (or the Book a room list) picked, when they are
  // on the floor on screen.
  const highlightKey =
    highlight && plan && highlight.building === plan.building && highlight.floor === plan.floor
      ? highlight.rooms.join("|")
      : "";
  const planHighlight = useMemo(() => (highlightKey ? highlightKey.split("|") : NO_RECORDS), [highlightKey]);

  // Bring picked rooms into view once their floor has loaded, once per pick.
  const framedRooms = useRef<string | null>(null);
  const pickedAt = useRef(0);
  useEffect(() => {
    // Only a new pick resets it: visiting another floor and coming back
    // doesn't fly to the rooms again.
    if (!highlight) framedRooms.current = null;
    else pickedAt.current = Date.now();
  }, [highlight]);
  useEffect(() => {
    if (!highlightKey || !map || !plan || !planData) return;
    // Moved the map since picking: leave it where they put it.
    if (userMovedAt.current > pickedAt.current) return;
    const key = `${plan.building}:${plan.level}:${highlightKey}`;
    if (framedRooms.current === key) return;
    const wanted = new Set(planHighlight.map((room) => normalizeRoomNumber(room) ?? room));
    const geometries = planData.features
      .filter((feature) => {
        if (feature.properties?.layer !== "room") return false;
        const number = normalizeRoomNumber(propertyRoomNumber(feature.properties.roomNumber));
        return number != null && wanted.has(number);
      })
      .map((feature) => feature.geometry);
    const bounds = boundsOf(geometries);
    if (!bounds) return;
    framedRooms.current = key;
    frameBounds(map, toLngLatBounds(bounds), {
      padding: cameraPadding(map, wide),
      maxZoom: 18.75,
      minZoom: FLOOR_PLAN_MIN_ZOOM,
      duration: prefersReducedMotion() ? 0 : 900,
    });
  }, [map, plan, planData, highlightKey, planHighlight, wide]);
  const stackPlans = plan ? floorPlans.get(plan.building) : undefined;
  // The rooms map keeps its flat free-and-booked plan, 3D or not.
  const stacked = threeD && plan && stackPlans && route.kind !== "rooms-map" ? plan : null;
  // FO's footprint is one shape for every floor; where the floor's own wall
  // (or the 3D stack) is drawn, FO's fills and outline step aside.
  // Keyed by contents: planRecords is a new array every render.
  const planKey = planRecords.join(",");
  const openRecords = useMemo(() => (planKey ? planKey.split(",") : []), [planKey]);
  const drawnElsewhere = stacked || outlined ? openRecords : NO_RECORDS;
  // The open building's other wings, cut at the top of the stack.
  const otherWings = stacked?.wing
    ? (stacked.wings ?? []).flatMap((wing) => (wing.code !== stacked.wing!.code && wing.record ? [wing.record] : []))
    : [];
  const capHeight = stacked && stackPlans ? Math.max(0, stackFor(stackPlans, stacked).slabs.at(-1)?.top ?? 0) : 0;
  const capKey = otherWings.length ? `${otherWings.join(",")}@${capHeight}` : "";
  const capped = useMemo(() => {
    if (!capKey) return null;
    const [records, height] = capKey.split("@");
    return { records: records!.split(","), height: Number(height) };
  }, [capKey]);

  return (
    <>
      <CampusDetailLayers theme={theme} visible={layers.campus} hiddenRecords={drawnElsewhere} />
      <BuildingLayers
        selectedRecordNumbers={outlinedRecords}
        colors={colors}
        drawnElsewhere={drawnElsewhere}
      />
      <StudyBuildingLayers
        spaces={spaces}
        buildingsBySlug={buildingsBySlug}
        colors={colors}
        show={data.loaded}
        hiddenRecords={drawnElsewhere}
      />
      {threeD ? (
        <ThreeDBuildings
          floorPlans={floorPlans}
          buildingsBySlug={buildingsBySlug}
          spaces={spaces}
          colors={colors}
          // Any open plan: the stack stands in for it, or (on the rooms map)
          // the flat plan has to stay visible.
          hidden={plan ? openRecords : NO_RECORDS}
          capped={capped}
        />
      ) : null}
      {stacked && stackPlans ? (
        <FloorStack3D plan={stacked} plans={stackPlans} colors={colors} highlight={planHighlight} />
      ) : (
        <FloorPlanLayers
          plan={plan ?? null}
          coloring={roomsMap ? undefined : settled.coloring}
          colors={colors}
          availability={route.kind === "rooms-map"}
          recordNumber={plate}
          highlight={planHighlight}
        />
      )}
      {route.kind === "rooms-map" && plan ? <RoomAvailabilityPin geojson={plan.geojson} /> : null}
      {plan ? <FloorLegend plan={plan} /> : null}
      {requested && stackPlans && stackPlans.length > 1 && route.kind !== "rooms-map" ? (
        <MapFloorPicker plan={requested} floors={stackPlans} pending={settled.pending} />
      ) : null}
      {!plan && data.loaded ? <StudyLegend /> : null}
      <CurbRampLayer colors={colors} visible={layers.curbRamps} />
      <EntranceLayer entrances={entrances} colors={colors} visible={layers.entrances} />
      {layers.spaces ? <SpacePins spots={spots} selectedKey={selectedSpotKey} onSelect={onSelectSpot} /> : null}
      <MarkerFocusGuard />

      {entrance ? <EntrancePopup entrance={entrance} onClose={() => setEntrance(null)} /> : null}

      <LayersPanel shown={layers} onChange={setLayers} error={error} />
    </>
  );
}

function EntrancePopup({ entrance, onClose }: { entrance: Entrance; onClose: () => void }) {
  const { data } = useMapState();
  const building = entrance.building_record_number ? data.buildings.get(entrance.building_record_number) : undefined;
  return (
    // The map's own clicks set and clear the entrance, so the popup doesn't
    // close itself on them.
    <Popup
      closeOnClick={false}
      onClose={onClose}
      maxWidth="18rem"
      longitude={entrance.lng}
      latitude={entrance.lat}
      offset={12}
      className="map-popup"
    >
      <div className="flex flex-col gap-1 text-sm">
        {building ? <span className="text-xs text-muted-foreground">{building.shortName || building.name}</span> : null}
        <span className="font-semibold">
          {entrance.automatic ? "Accessible entrance, automatic door" : "Accessible entrance, manual door"}
        </span>
        {entrance.floor_label ? <span>{floorName(entrance.floor_label)}</span> : null}
        {entrance.location_description ? <span>{sentence(entrance.location_description)}</span> : null}
        {entrance.notes ? <span className="text-muted-foreground">{entrance.notes}</span> : null}
      </div>
    </Popup>
  );
}
