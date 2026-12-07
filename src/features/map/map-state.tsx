"use client";

import {
  Suspense,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useSearchParams } from "next/navigation";
import { type SpaceSearch, useSpaceSearch } from "@/features/spaces";
import { HOME_ROUTE, stackForRoute, type PanelRoute } from "@/features/side-view/panel-route";
import { RoomsDataProvider } from "@/features/side-view/rooms-map/rooms-data";
import { EMPTY_SPACE_FILTERS, type SpaceFilters } from "./space-filters";
import {
  historyStateWithoutNextKeys,
  hrefWithGroupSize,
  parseGroupSize,
  PEOPLE_PARAM,
  resolveVisitGroupSize,
  type GroupSize,
} from "./group-size";
import type { LayerToggles } from "./layers-panel";
import { withWingRecords } from "./building-records";
import { defaultLevel, needsWing, pickLevel, type LevelRequest } from "./floor-wings";
import { useLevelRooms } from "./plan-levels";
import { type FloorPlan, useFloorIndex } from "./use-floor-index";
import { type Entrance, type MapData, useMapData } from "./use-map-data";
import { PanelQuerySync, usePanelStack } from "./use-panel-stack";

export type { GroupSize } from "./group-size";
export type { PanelRoute };
export type { SpaceFilters } from "./space-filters";

// What the map's camera and outline follow. A building can be one of ours
// (slug), one only FO knows about (recordNumber), or both. The panel itself
// shows `route`, which may be a screen inside that building.
export type MapSelection =
  | { kind: "building"; slug: string | null; recordNumber: string | null; name: string }
  | { kind: "space"; slug: string };

// Asks the map to move its camera to a selection. `key` changes on every
// request, so asking twice for the same place moves it twice.
export type CameraRequest = {
  key: number;
  selection: MapSelection;
  // Used when the building point is not loaded yet. The rooms map frames the
  // floor sheet so the plan is on screen.
  bounds?: [[number, number], [number, number]];
  // A rooms-map link whose floor index hasn't loaded: wait for the copy of
  // this request that carries the floor's bounds.
  awaitingBounds?: boolean;
};

function planBounds(plans: FloorPlan[] | undefined, floor: number, wing?: string | null): CameraRequest["bounds"] {
  const plan = (plans ? pickLevel(plans, { floor, wing }) : null) ?? plans?.[0];
  const corners = plan?.corners;
  if (!corners?.length) return undefined;
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  for (const pair of corners) {
    const lng = pair[0];
    const lat = pair[1];
    if (typeof lng !== "number" || typeof lat !== "number") return undefined;
    west = Math.min(west, lng);
    south = Math.min(south, lat);
    east = Math.max(east, lng);
    north = Math.max(north, lat);
  }
  if (west === Infinity) return undefined;
  return [
    [west, south],
    [east, north],
  ];
}

/** Rooms on one floor of a building, by room number as the plan draws them. */
export type RoomHighlight = { building: string; floor: number; rooms: string[]; wing?: string | null };

// The floor someone picked for a building: a floor number, null for Off, and
// what picks the wing where the floor has several.
type FloorChoice = { building: string; floor: number | null; wing?: string | null; rooms?: string[] };

type MapState = {
  data: MapData;
  search: SpaceSearch;
  // The panel stack. The last entry is on screen. Home is the default panel.
  stack: PanelRoute[];
  route: PanelRoute;
  // The place the camera and the floor plan follow, or null on Home.
  selection: MapSelection | null;
  canGoBack: boolean;
  push: (route: PanelRoute) => void;
  back: () => void;
  // Selecting a building on the map starts a new stack.
  reset: (route: PanelRoute) => void;
  // Older callers. `replace` resets; otherwise the place is pushed. From Home
  // a selection resets, unless it came from search results (QA-009).
  select: (selection: MapSelection, options?: { replace?: boolean; moveCamera?: boolean }) => void;
  clear: () => void;
  camera: CameraRequest | null;
  // The door whose popup is open. Separate from the panel: it's a detail on
  // the map, not a place.
  entrance: Entrance | null;
  setEntrance: (entrance: Entrance | null) => void;
  layers: LayerToggles;
  setLayers: (layers: LayerToggles) => void;
  // The 3D view: tilted, buildings extruded, the open building as a stack
  // of its floors (three-d.ts).
  threeD: boolean;
  setThreeD: (on: boolean) => void;
  // Rooms to pick out on the plan: the open space's tagged rooms, or the
  // room picked in the Book a room list. The map shows that floor and
  // brings the rooms into view.
  highlight: RoomHighlight | null;
  setHighlight: (highlight: RoomHighlight | null) => void;
  floorPlans: Map<string, FloorPlan[]>;
  // The plan drawn for the selected building, or null for none.
  plan: FloorPlan | null;
  // Its level ("2", or "N2" for one wing's floor; see floor-wings.ts) and
  // floor number, or null for none.
  level: string | null;
  floor: number | null;
  // Pick a plan by level id, or null for Off.
  setLevel: (level: string | null) => void;
  // A click on a wing's footprint (FO record) shows that wing's plans.
  showWing: (slug: string, record: string) => void;
  // Show a floor, or null for Off. Where the floor has several wings, `hint`
  // picks one: a wing code, or room numbers that should be on it.
  setFloor: (floor: number | null, hint?: { wing?: string | null; rooms?: readonly string[] }) => void;
  // The floor the rooms map last showed for this building. Null until it has
  // been open, so the first visit can pick the floor with the most free rooms.
  rememberedFloor: number | null;
  // Change the open rooms map without pushing, so Back still returns to Rooms.
  setRoomsMap: (patch: { floor?: number; wing?: string | null; roomId?: string | null }) => void;
  // "How many people?" null means not chosen. Ranking scores a group size
  // only when one is set. Mirrored to ?people= (just-me, 2-3, 4+).
  groupSize: GroupSize | null;
  setGroupSize: (groupSize: GroupSize | null) => void;
  // Home quick chips. They hide spaces, and they share this object with any
  // other map filter that sets the same flags.
  filters: SpaceFilters;
  setFilters: (filters: SpaceFilters) => void;
};

const MapStateContext = createContext<MapState | null>(null);

// Tells useSyncExternalStore that ?people= changed. replaceState does not
// fire popstate, and a Next navigation does not go through setGroupSize.
const GROUP_SIZE_URL_EVENT = "soothe-group-size";
const MAP_PATH = "/map";

// The choice for this visit. The first map URL establishes it. After that,
// panel Back rewrites the entry to this choice, so an older ?people= cannot
// replace a newer one.
let retainedGroupSize: GroupSize | null | undefined;

function subscribeToGroupSizeUrl(onChange: () => void) {
  const onPop = () => {
    syncVisitGroupSize();
    onChange();
  };
  window.addEventListener("popstate", onPop);
  window.addEventListener(GROUP_SIZE_URL_EVENT, onChange);
  return () => {
    window.removeEventListener("popstate", onPop);
    window.removeEventListener(GROUP_SIZE_URL_EVENT, onChange);
  };
}

function groupSizeFromLocation(): GroupSize | null {
  return parseGroupSize(new URLSearchParams(window.location.search).get(PEOPLE_PARAM));
}

function serverGroupSize(): GroupSize | null {
  return null;
}

function notifyGroupSizeUrl() {
  window.dispatchEvent(new Event(GROUP_SIZE_URL_EVENT));
}

function writeGroupSizeToUrl(next: GroupSize | null) {
  const href = hrefWithGroupSize(window.location, next);
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (href === current) return;
  window.history.replaceState(historyStateWithoutNextKeys(window.history.state), "", href);
}

// On the map, keep the visit's group size. Leave other pages alone.
function syncVisitGroupSize() {
  if (window.location.pathname !== MAP_PATH) return;
  const next = resolveVisitGroupSize(retainedGroupSize, groupSizeFromLocation());
  retainedGroupSize = next.groupSize;
  if (!next.rewrite) return;
  try {
    writeGroupSizeToUrl(next.groupSize);
  } catch {
    // The choice stays in memory for this visit when the URL can't be written.
  }
}

function routeFromSelection(selection: MapSelection): PanelRoute {
  if (selection.kind === "space") return { kind: "space", id: selection.slug };
  return {
    kind: "building",
    slug: selection.slug,
    recordNumber: selection.recordNumber,
    name: selection.name,
  };
}

function placeOf(route: PanelRoute): MapSelection | null {
  if (route.kind === "space") return { kind: "space", slug: route.id };
  if (route.kind === "building") {
    return {
      kind: "building",
      slug: route.slug,
      recordNumber: route.recordNumber ?? null,
      name: route.name ?? "",
    };
  }
  return null;
}

// The building a stack is about, including Hours and the other screens that
// belong to one. Preferences and Your spots keep whatever place is under them.
function mapSelectionFor(stack: PanelRoute[], data: MapData): MapSelection | null {
  for (let index = stack.length - 1; index >= 0; index--) {
    const route = stack[index];
    if (route.kind === "space") return { kind: "space", slug: route.id };
    if (route.kind === "building") {
      const slug = buildingRouteSlug(route, data);
      const known = slug ? data.buildingsBySlug.get(slug) : undefined;
      return {
        kind: "building",
        slug,
        recordNumber: route.recordNumber ?? known?.recordNumber ?? null,
        name: route.name || known?.name || "Building",
      };
    }
    if (
      route.kind === "hours" ||
      route.kind === "spaces" ||
      route.kind === "rooms" ||
      route.kind === "rooms-map" ||
      route.kind === "photos"
    ) {
      const known = data.buildingsBySlug.get(route.slug);
      return {
        kind: "building",
        slug: route.slug,
        recordNumber: known?.recordNumber ?? null,
        name: known?.name ?? route.slug,
      };
    }
  }
  return null;
}

// A building route from a footprint click carries FO's record number. One
// clicked before the floor index loaded, or an older link to Hatcher's north
// wing, has no slug; the wing's record still names our building.
export function buildingRouteSlug(
  route: { slug: string | null; recordNumber?: string | null },
  data: Pick<MapData, "buildings">,
): string | null {
  return route.slug ?? (route.recordNumber ? (data.buildings.get(route.recordNumber)?.slug ?? null) : null);
}

function buildingSlugFor(stack: PanelRoute[], data: MapData): string | null {
  for (let index = stack.length - 1; index >= 0; index--) {
    const route = stack[index];
    if (route.kind === "building") return buildingRouteSlug(route, data);
    if (
      route.kind === "hours" ||
      route.kind === "spaces" ||
      route.kind === "rooms" ||
      route.kind === "rooms-map" ||
      route.kind === "photos"
    ) {
      return route.slug;
    }
    if (route.kind === "space") {
      return data.spaces.find((space) => space.slug === route.id)?.building?.slug ?? null;
    }
  }
  return null;
}

// True once there's enough loaded to aim the camera. Firing earlier spends
// the request and the map never moves.
function canFly(selection: MapSelection, data: MapData) {
  if (selection.kind === "space") {
    if (!data.loaded) return false;
    const space = data.spaces.find((item) => item.slug === selection.slug);
    if (!space) return true;
    return (space.lng ?? space.building?.lng) != null && (space.lat ?? space.building?.lat) != null;
  }
  if (selection.recordNumber) return true;
  if (!selection.slug || !data.loaded) return false;
  const building = data.buildingsBySlug.get(selection.slug);
  if (!building) return true;
  return building.recordNumber != null || (building.lat != null && building.lng != null);
}

// The map page's shared state: data, search, the panel stack, layers and
// floors. The map, the dock and the phone screens all read it, so none of
// them owns another.
export function MapStateProvider({ children }: { children: ReactNode }) {
  const mapData = useMapData();
  const search = useSpaceSearch(mapData.spaces);
  const floorPlans = useFloorIndex();
  // Hatcher's north wing is its own FO footprint; the floor index ties it
  // to our building (building-records.ts).
  const data = useMemo(() => withWingRecords(mapData, floorPlans), [mapData, floorPlans]);
  const floorPlansRef = useRef(floorPlans);
  const panel = usePanelStack();
  const panelRef = useRef(panel);
  const [camera, setCamera] = useState<CameraRequest | null>(null);
  const [entrance, setEntrance] = useState<Entrance | null>(null);
  const [layers, setLayers] = useState<LayerToggles>({
    campus: true,
    entrances: true,
    curbRamps: true,
    spaces: true,
  });
  const [threeD, setThreeD] = useState(false);
  const [highlight, setHighlightState] = useState<RoomHighlight | null>(null);
  // Same rooms, same object: a screen that sets it on every render doesn't
  // re-run the map's effects.
  const setHighlight = useCallback((next: RoomHighlight | null) => {
    setHighlightState((current) => (sameHighlight(current, next) ? current : next));
  }, []);
  const [floorChoice, setFloorChoice] = useState<FloorChoice | null>(null);
  const [userMoved, setUserMoved] = useState(false);
  const [filters, setFilters] = useState<SpaceFilters>(EMPTY_SPACE_FILTERS);
  // The URL is the stored value, so a reload keeps the choice.
  const groupSize = useSyncExternalStore(subscribeToGroupSizeUrl, groupSizeFromLocation, serverGroupSize);

  const { stack, route } = panel;
  const selection = useMemo(() => mapSelectionFor(stack, data), [stack, data]);
  // A shared link should open on its building once the map can aim there.
  // Later navigation sets `camera` itself and this stays unused.
  const initialFly = useMemo<CameraRequest | null>(() => {
    if (userMoved || route.kind === "home") return null;
    const place = mapSelectionFor(stackForRoute(route), data);
    if (!place || !canFly(place, data)) return null;
    const bounds =
      route.kind === "rooms-map" ? planBounds(floorPlans.get(route.slug), route.floor, route.wing) : undefined;
    // Key 0: follow() numbers its requests from 1, so the map can tell this
    // one has been handled even as the data it's rebuilt from keeps loading.
    if (bounds) return { key: 0, selection: place, bounds };
    return { key: 0, selection: place, ...(route.kind === "rooms-map" ? { awaitingBounds: true } : {}) };
  }, [userMoved, route, data, floorPlans]);

  useEffect(() => {
    panelRef.current = panel;
  }, [panel]);
  useEffect(() => {
    floorPlansRef.current = floorPlans;
  }, [floorPlans]);

  // The plan on screen, for rememberFloor to keep its wing.
  const planRef = useRef<FloorPlan | null>(null);
  const rememberFloor = useCallback((leaving: PanelRoute) => {
    if (leaving.kind !== "rooms-map") return;
    const shown = planRef.current;
    const wing =
      leaving.wing ??
      (shown && shown.building === leaving.slug && shown.floor === leaving.floor ? shown.wing?.code : null) ??
      null;
    setFloorChoice({ building: leaving.slug, floor: leaving.floor, wing });
  }, []);

  // A click on one wing's footprint (Hatcher North) shows that wing's
  // lowest level, unless one of its levels is already up.
  const showWing = useCallback((slug: string, record: string) => {
    const first = floorPlansRef.current.get(slug)?.find((plan) => plan.wing?.record === record);
    if (!first?.wing) return;
    const shown = planRef.current;
    if (shown && shown.building === slug && shown.wing?.code === first.wing.code) return;
    setFloorChoice({ building: slug, floor: first.floor, wing: first.wing.code });
  }, []);

  const follow = useCallback(
    (next: PanelRoute) => {
      const place = placeOf(next) ?? (next.kind === "rooms-map" ? mapSelectionFor([next], data) : null);
      if (!place) return;
      const bounds =
        next.kind === "rooms-map" ? planBounds(floorPlans.get(next.slug), next.floor, next.wing) : undefined;
      setUserMoved(true);
      setCamera((current) => ({
        key: (current?.key ?? 0) + 1,
        selection: place,
        ...(bounds ? { bounds } : {}),
      }));
    },
    [data, floorPlans],
  );

  // `moveCamera` is false for Close and for search, which leave the map where
  // it is. A place screen recenters, including a second tap on the same one.
  const commit = useCallback(
    (next: PanelRoute, mode: "push" | "reset", moveCamera: boolean) => {
      rememberFloor(panelRef.current.route);
      setUserMoved(true);
      setEntrance(null);
      if (mode === "reset") panelRef.current.reset(next);
      else panelRef.current.push(next);
      if (moveCamera) follow(next);
    },
    [follow, rememberFloor],
  );
  const push = useCallback((next: PanelRoute) => commit(next, "push", true), [commit]);
  const reset = useCallback((next: PanelRoute) => commit(next, "reset", true), [commit]);
  const back = useCallback(() => {
    rememberFloor(panelRef.current.route);
    panelRef.current.back();
  }, [rememberFloor]);
  const clear = useCallback(() => commit(HOME_ROUTE, "reset", false), [commit]);

  // Browser Back doesn't go through `back`. Keep the floor it was showing.
  useEffect(() => {
    const onPop = () => rememberFloor(panelRef.current.route);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [rememberFloor]);
  // Read in `select` without making it change on every keystroke.
  const queryRef = useRef(search.query);
  useEffect(() => {
    queryRef.current = search.query;
  }, [search.query]);
  const select = useCallback<MapState["select"]>(
    (next, { replace = false, moveCamera = true } = {}) => {
      const panelRoute = routeFromSelection(next);
      // From Home a selection starts over, except from search results: Back
      // then returns to the results, with focus on the row that was picked
      // (QA-009).
      const fromResults = panelRef.current.route.kind === "home" && queryRef.current.trim().length > 0;
      const mode = replace || (panelRef.current.route.kind === "home" && !fromResults) ? "reset" : "push";
      commit(panelRoute, mode, moveCamera);
    },
    [commit],
  );

  const buildingSlug = buildingSlugFor(stack, data);
  const floors = buildingSlug ? floorPlans.get(buildingSlug) : undefined;
  const roomsMapRoom = route.kind === "rooms-map" ? (route.roomId ?? null) : null;
  // What asks for a plan: the rooms map's floor (and wing), a floor someone
  // picked, or nothing, which shows the building's default level.
  const request = useMemo<LevelRequest | null>(() => {
    if (route.kind === "rooms-map") {
      return { floor: route.floor, wing: route.wing ?? null, rooms: roomsMapRoom ? [roomsMapRoom] : null };
    }
    if (floorChoice && floorChoice.building === buildingSlug) return floorChoice;
    return null;
  }, [route, roomsMapRoom, floorChoice, buildingSlug]);
  const levelRooms = useLevelRooms(floors, request);
  let plan: FloorPlan | null = null;
  if (floors?.length) {
    // Not the selection's record: search and building links carry our
    // row's record (Hatcher South, 1000181) too. A footprint click picks
    // its wing through showWing; anything else opens on the first level.
    if (!request) plan = defaultLevel(floors);
    else if (request.floor != null) {
      const ambiguous = needsWing(floors, request);
      // With two wings on the floor, wait for the rooms that pick one rather
      // than draw the other wing first. A rooms map with neither a wing nor
      // a room waits for its drawer to pick the wing from the bookable rooms.
      const waiting =
        ambiguous && (request.rooms?.length ? levelRooms == null : route.kind === "rooms-map");
      plan = waiting ? null : pickLevel(floors, request, levelRooms);
    }
  }
  useEffect(() => {
    planRef.current = plan;
  }, [plan]);
  const setFloor = useCallback<MapState["setFloor"]>(
    (next, hint) => {
      if (!buildingSlug) return;
      setFloorChoice({
        building: buildingSlug,
        floor: next,
        wing: hint?.wing ?? null,
        ...(hint?.rooms?.length ? { rooms: [...hint.rooms] } : {}),
      });
    },
    [buildingSlug],
  );
  const setLevel = useCallback(
    (next: string | null) => {
      if (!buildingSlug) return;
      const chosen = next == null ? null : floorPlansRef.current.get(buildingSlug)?.find((item) => item.level === next);
      if (next != null && !chosen) return;
      setFloorChoice({ building: buildingSlug, floor: chosen?.floor ?? null, wing: chosen?.wing?.code ?? null });
    },
    [buildingSlug],
  );
  const setRoomsMap = useCallback<MapState["setRoomsMap"]>((patch) => {
    const current = panelRef.current.route;
    if (current.kind !== "rooms-map") return;
    const floor = patch.floor ?? current.floor;
    const floorChanged = patch.floor != null && patch.floor !== current.floor;
    const wing = patch.wing !== undefined ? patch.wing || undefined : floorChanged ? undefined : current.wing;
    // Naming the wing of a floor the route left open keeps the room; moving
    // to another wing or floor drops it.
    const wingChanged = current.wing != null && wing !== current.wing;
    const roomId =
      patch.roomId === null || ((floorChanged || wingChanged) && patch.roomId === undefined)
        ? undefined
        : patch.roomId === undefined
          ? current.roomId
          : patch.roomId || undefined;
    const next: PanelRoute = {
      kind: "rooms-map",
      slug: current.slug,
      floor,
      ...(wing ? { wing } : {}),
      ...(roomId ? { roomId } : {}),
    };
    if (!panelRef.current.replace(next)) return;
    setEntrance(null);
  }, []);
  const rememberedFloor =
    floorChoice && floorChoice.building === buildingSlug && floorChoice.floor != null ? floorChoice.floor : null;

  // replaceState updates the address bar before this returns, so a second
  // choice in the same turn sees the first. App history keys (the panel
  // stack) are passed through; Next's own keys are left for its patch to copy.
  const setGroupSize = useCallback((next: GroupSize | null) => {
    if (typeof window === "undefined") return;
    const previous = retainedGroupSize;
    retainedGroupSize = next;
    try {
      writeGroupSizeToUrl(next);
    } catch {
      retainedGroupSize = previous;
      return;
    }
    notifyGroupSizeUrl();
  }, []);

  const setQuery = search.setQuery;
  const value = useMemo<MapState>(
    () => ({
      data,
      search: {
        ...search,
        // Typing a search returns to Home, which lists the matches.
        setQuery: (query: string) => {
          setQuery(query);
          if (panelRef.current.route.kind !== "home") {
            rememberFloor(panelRef.current.route);
            setUserMoved(true);
            setEntrance(null);
            panelRef.current.reset(HOME_ROUTE);
          }
        },
      },
      stack,
      route,
      selection,
      canGoBack: panel.canGoBack,
      push,
      back,
      reset,
      select,
      clear,
      camera: camera ?? initialFly,
      entrance,
      setEntrance,
      layers,
      setLayers,
      threeD,
      setThreeD,
      highlight,
      setHighlight,
      floorPlans,
      plan,
      level: plan?.level ?? null,
      floor: plan?.floor ?? null,
      setLevel,
      setFloor,
      showWing,
      rememberedFloor,
      setRoomsMap,
      groupSize,
      setGroupSize,
      filters,
      setFilters,
    }),
    [
      data,
      search,
      setQuery,
      stack,
      route,
      selection,
      panel.canGoBack,
      push,
      back,
      reset,
      select,
      clear,
      camera,
      initialFly,
      rememberFloor,
      entrance,
      layers,
      threeD,
      highlight,
      setHighlight,
      floorPlans,
      plan,
      setLevel,
      setFloor,
      showWing,
      rememberedFloor,
      setRoomsMap,
      groupSize,
      setGroupSize,
      filters,
    ],
  );

  return (
    <MapStateContext value={value}>
      {/* Only these children read the query string, so the dock and the map
          stay in the prerendered HTML. */}
      <Suspense fallback={null}>
        <PanelQuerySync onParams={panel.adoptUrl} />
        <GroupSizeFromUrl />
      </Suspense>
      <RoomsDataProvider buildingSlug={route.kind === "rooms" || route.kind === "rooms-map" ? route.slug : null}>
        {children}
      </RoomsDataProvider>
    </MapStateContext>
  );
}

// Next can change the query without a popstate. Keep the visit's group size
// on the URL, including after panel Back.
function GroupSizeFromUrl() {
  const searchParams = useSearchParams();
  useEffect(() => {
    syncVisitGroupSize();
    notifyGroupSizeUrl();
  }, [searchParams]);
  return null;
}

function sameHighlight(a: RoomHighlight | null, b: RoomHighlight | null) {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.building === b.building &&
    a.floor === b.floor &&
    (a.wing ?? null) === (b.wing ?? null) &&
    a.rooms.length === b.rooms.length &&
    a.rooms.every((room, i) => room === b.rooms[i])
  );
}

export function useMapState() {
  const state = useContext(MapStateContext);
  if (!state) throw new Error("useMapState must be used inside <MapStateProvider>");
  return state;
}

// The building a selection is in: the building itself, or a space's.
export function useSelectedBuilding() {
  const { selection, data } = useMapState();
  if (selection?.kind === "building") return selection;
  if (selection?.kind === "space") {
    const building = data.spaces.find((space) => space.slug === selection.slug)?.building;
    if (!building) return null;
    const ours = data.buildingsBySlug.get(building.slug);
    return { kind: "building", slug: building.slug, recordNumber: ours?.recordNumber ?? null, name: building.name } as const;
  }
  return null;
}
