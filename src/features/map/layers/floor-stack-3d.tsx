"use client";

import { MapView, type Layer as DeckLayer } from "@deck.gl/core";
import { PathLayer, SolidPolygonLayer, TextLayer } from "@deck.gl/layers";
import { MapboxOverlay, type MapboxOverlayProps } from "@deck.gl/mapbox";
import { useEffect, useMemo, useState } from "react";
import { useControl } from "react-map-gl/maplibre";
import { stackFor } from "../three-d";
import type { FloorPlan } from "../use-floor-index";
import type { MapColors } from "../use-map-colors";
import { NOISE_TOKEN, useFloorColoring } from "./floor-noise";
import { LABEL_RANK, NOISE_LEVELS } from "./floor-noise-rooms";
import { geometryCenter, normalizeRoomNumber } from "./room-match";

// The open building in 3D, drawn with deck.gl on its own canvas over the
// map, following MapLibre's camera. MapLibre can't place a fill above the
// ground or below it; deck.gl takes a height on every coordinate. (Drawing
// inside MapLibre's context, "interleaved", can't be detached and attached
// again, which turning 3D off and on does.) Each floor up to the open one is a
// slab in that floor's own outline, at its real height (basements under
// the street), and the open floor is its floor plan, flat, as on the 2D map:
// rooms in their noise colors, walls, outlines and room names.

type RGBA = [number, number, number, number];
type Ring3 = [number, number, number][];
type PolygonGeometry = GeoJSON.Polygon | GeoJSON.MultiPolygon;
type OutlineFeature = GeoJSON.Feature<PolygonGeometry, { sheet: string; floor: number; building: string }>;

// Each layer of the open floor sits a little above the one under it, so
// the flat layers don't fight over the same depth.
const PLATE = 0.3;
const WALLS = 0.45;
const ROOMS = 0.6;
const LINES = 0.75;
const PICKED = 0.9;
const LABELS = 1.2;

let outlines: Promise<OutlineFeature[]> | null = null;

function loadOutlines() {
  outlines ??= fetch("/floor-plans/outlines.geojson")
    .then((response) => (response.ok ? response.json() : { features: [] }))
    .then((json: { features?: OutlineFeature[] }) => json.features ?? [])
    .catch(() => {
      outlines = null;
      return [];
    });
  return outlines;
}

function useOutlines(building: string) {
  const [all, setAll] = useState<OutlineFeature[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    void loadOutlines().then((features) => {
      if (!cancelled) setAll(features);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return useMemo(() => (all ?? []).filter((f) => f.properties.building === building), [all, building]);
}

/** "#3d6b4f" or "rgb(…)" to deck.gl's [r, g, b, a]. */
export function rgba(color: string, alpha = 1): RGBA {
  const value = color.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value)?.[1];
  if (hex) {
    const full = hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex;
    const n = Number.parseInt(full, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, Math.round(alpha * 255)];
  }
  const parts = /^rgba?\(([^)]+)\)$/i.exec(value)?.[1]?.split(/[\s,/]+/).filter(Boolean).map(Number);
  if (parts && parts.length >= 3 && parts.slice(0, 3).every(Number.isFinite)) {
    const a = parts[3] != null && Number.isFinite(parts[3]) ? parts[3] : 1;
    return [parts[0]!, parts[1]!, parts[2]!, Math.round(a * alpha * 255)];
  }
  return [128, 128, 128, Math.round(alpha * 255)];
}

function percent(value: string, fallback: number) {
  const n = Number.parseFloat(value);
  if (!Number.isFinite(n)) return fallback;
  return value.trim().endsWith("%") ? n / 100 : n;
}

/** A polygon's or multipolygon's rings, lifted to height z. */
function polygonsAt(geometry: GeoJSON.Geometry | null | undefined, z: number): Ring3[][] {
  if (!geometry) return [];
  const polygons =
    geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
  return polygons.map((rings) => rings.map((ring) => ring.map(([lng, lat]) => [lng!, lat!, z] as [number, number, number])));
}

type Slab = { polygon: Ring3[]; height: number; color: RGBA };
type Room = { polygon: Ring3[]; color: RGBA };
type Line = { path: Ring3; color: RGBA; width: number };
type Label = { position: [number, number, number]; text: string };

export default function FloorStack3D({
  plan,
  plans,
  colors,
  highlight,
}: {
  plan: FloorPlan;
  plans: readonly FloorPlan[];
  colors: MapColors;
  /** Room numbers to pick out on the open floor. */
  highlight: readonly string[];
}) {
  const coloring = useFloorColoring(plan);
  const outlineFeatures = useOutlines(plan.building);
  const stack = useMemo(() => stackFor(plans, plan), [plans, plan]);
  const floorZ = stack.floorBase;

  const slabs = useMemo<Slab[]>(() => {
    const out: Slab[] = [];
    for (const slab of stack.slabs) {
      const shapes = outlineFeatures.filter((f) => slab.sheets.includes(f.properties.sheet)).map((f) => f.geometry);
      const below = slab.base < 0;
      const color = slab.current
        ? rgba(colors.card)
        : below
          ? rgba(colors["muted-foreground"], 0.75)
          : rgba(colors.card, 0.92);
      for (const geometry of shapes) {
        for (const polygon of polygonsAt(geometry, slab.base)) {
          out.push({ polygon, height: slab.current ? PLATE : slab.top - slab.base, color });
        }
      }
    }
    return out;
  }, [stack, outlineFeatures, colors]);

  // The street level around the building, when the open floor is under it.
  const ground = useMemo<Line[]>(() => {
    if (floorZ >= 0) return [];
    const groundSheets = new Set(
      plans
        .filter((p) => (p.wing?.code ?? null) === (plan.wing?.code ?? null) && p.floor >= 1)
        .sort((a, b) => a.floor - b.floor)[0]
        ?.sheets?.map((sheet) => sheet.sheet) ?? [],
    );
    const color = rgba(colors.foreground, 0.55);
    return outlineFeatures
      .filter((f) => groundSheets.has(f.properties.sheet))
      .flatMap((f) => polygonsAt(f.geometry, 0).map((rings) => ({ path: rings[0]!, color, width: 2 })));
  }, [floorZ, plans, plan.wing, outlineFeatures, colors]);

  const picked = useMemo(() => new Set(highlight.map((room) => normalizeRoomNumber(room) ?? room)), [highlight]);

  const floor = useMemo(() => {
    const features = coloring.planData?.features ?? [];
    const noiseColor = new Map<string, RGBA>();
    const noiseAlpha = percent(colors["noise-fill-opacity"], 0.72);
    for (const level of NOISE_LEVELS) {
      for (const room of coloring.byNoise[level]) {
        if (!noiseColor.has(room)) noiseColor.set(room, rgba(colors[NOISE_TOKEN[level]], noiseAlpha));
      }
    }
    const staff = new Set(coloring.staffRooms);
    const walls: Room[] = [];
    const rooms: Room[] = [];
    const lines: Line[] = [];
    const highlighted: Room[] = [];
    const highlightLines: Line[] = [];
    const labels: Label[] = [];
    const card = rgba(colors.card);
    const staffColor = rgba(colors["floor-staff"], 0.6);
    const lineColor = rgba(colors.foreground, 0.8);
    const wallColor = rgba(colors["muted-foreground"], 0.9);
    const pickedFill = rgba(colors.card, 0.35);
    const pickedLine = rgba(colors.foreground);
    const pickedCasing = rgba(colors.card);
    for (const feature of features) {
      const properties = (feature.properties ?? {}) as Record<string, unknown>;
      if (properties.layer === "structure") {
        for (const polygon of polygonsAt(feature.geometry, floorZ + WALLS)) walls.push({ polygon, color: wallColor });
        continue;
      }
      if (properties.layer !== "room") continue;
      const number = typeof properties.roomNumber === "string" ? properties.roomNumber.trim() : "";
      const key = normalizeRoomNumber(number);
      const color = noiseColor.get(number) ?? (staff.has(number) ? staffColor : card);
      for (const polygon of polygonsAt(feature.geometry, floorZ + ROOMS)) rooms.push({ polygon, color });
      for (const polygon of polygonsAt(feature.geometry, floorZ + LINES)) {
        lines.push({ path: polygon[0]!, color: lineColor, width: 1 });
      }
      const isPicked = key != null && picked.has(key);
      if (isPicked) {
        for (const polygon of polygonsAt(feature.geometry, floorZ + PICKED)) {
          highlighted.push({ polygon, color: pickedFill });
          highlightLines.push({ path: polygon[0]!, color: pickedCasing, width: 9 });
          highlightLines.push({ path: polygon[0]!, color: pickedLine, width: 4 });
        }
      }
      const rank = typeof properties.labelRank === "number" ? properties.labelRank : LABEL_RANK.room;
      const name = typeof properties.roomName === "string" && properties.roomName.trim() ? properties.roomName : number;
      if (name && (isPicked || rank <= LABEL_RANK.named)) {
        const center = geometryCenter(feature.geometry as { type: string; coordinates: unknown });
        if (center) labels.push({ position: [center[0], center[1], floorZ + LABELS], text: name });
      }
    }
    return { walls, rooms, lines, highlighted, highlightLines, labels };
  }, [coloring, colors, floorZ, picked]);

  const layers = useMemo<DeckLayer[]>(() => {
    const common = { pickable: false } as const;
    return [
      new SolidPolygonLayer<Slab>({
        ...common,
        id: "floor-3d-slabs",
        data: slabs,
        extruded: true,
        getPolygon: (d) => d.polygon,
        getElevation: (d) => d.height,
        getFillColor: (d) => d.color,
      }),
      new PathLayer<Line>({
        ...common,
        id: "floor-3d-ground",
        data: ground,
        getPath: (d) => d.path,
        getColor: (d) => d.color,
        getWidth: (d) => d.width,
        widthUnits: "pixels",
      }),
      new SolidPolygonLayer<Room>({
        ...common,
        id: "floor-3d-walls",
        data: floor.walls,
        getPolygon: (d) => d.polygon,
        getFillColor: (d) => d.color,
      }),
      new SolidPolygonLayer<Room>({
        ...common,
        id: "floor-3d-rooms",
        data: floor.rooms,
        getPolygon: (d) => d.polygon,
        getFillColor: (d) => d.color,
      }),
      new PathLayer<Line>({
        ...common,
        id: "floor-3d-room-lines",
        data: floor.lines,
        getPath: (d) => d.path,
        getColor: (d) => d.color,
        getWidth: (d) => d.width,
        widthUnits: "pixels",
      }),
      new SolidPolygonLayer<Room>({
        ...common,
        id: "floor-3d-picked",
        data: floor.highlighted,
        getPolygon: (d) => d.polygon,
        getFillColor: (d) => d.color,
      }),
      new PathLayer<Line>({
        ...common,
        id: "floor-3d-picked-lines",
        data: floor.highlightLines,
        getPath: (d) => d.path,
        getColor: (d) => d.color,
        getWidth: (d) => d.width,
        widthUnits: "pixels",
      }),
      new TextLayer<Label>({
        ...common,
        id: "floor-3d-labels",
        data: floor.labels,
        getPosition: (d) => d.position,
        getText: (d) => d.text,
        getSize: 12,
        sizeUnits: "pixels",
        getColor: rgba(colors.foreground),
        background: true,
        getBackgroundColor: rgba(colors.card, 0.9),
        backgroundPadding: [3, 1],
        fontFamily: "system-ui, -apple-system, Segoe UI, sans-serif",
        fontWeight: 600,
        characterSet: "auto",
        maxWidth: 10,
        wordBreak: "break-word",
      }),
    ];
  }, [slabs, ground, floor, colors]);

  return <DeckOverlay layers={layers} />;
}

type OverlayControl = {
  deck: MapboxOverlay;
  onAdd: (map: import("maplibre-gl").Map) => HTMLElement;
  onRemove: () => void;
};

// deck.gl as a MapLibre control, on its own canvas above the map's.
function DeckOverlay({ layers }: { layers: DeckLayer[] }) {
  const control = useControl<OverlayControl>(() => {
    const deck = new MapboxOverlay({
      interleaved: false,
      layers: [],
      // MapboxOverlayProps types views as null (DeckProps' default); the
      // overlay reads a "mapbox" view at runtime (_getViews).
      ...({
        // The overlay's own view (id "mapbox" replaces its default). The
        // default far plane is 1.01x the distance to the ground, so from
        // straight above everything under the street (basements) fell past
        // it and wasn't drawn.
        views: new MapView({ id: "mapbox", farZMultiplier: 4 }),
      } as unknown as MapboxOverlayProps),
    });
    const placeholder = document.createElement("div");
    return {
      deck,
      // MapLibre puts a control's element in its control corner, which sits
      // above popups and markers, so the floors covered an entrance's popup.
      // The deck canvas goes right after the map's canvas instead: over the
      // flat map, under the markers and popups that follow it.
      onAdd(map) {
        const element = deck.onAdd(map);
        map.getCanvas().after(element);
        return placeholder;
      },
      onRemove() {
        deck.onRemove();
        // MapLibre leaves removing a control's element to the control.
        placeholder.remove();
      },
    };
  });
  const overlay = control.deck;
  useEffect(() => {
    overlay.setProps({ layers });
  }, [overlay, layers]);
  return null;
}

