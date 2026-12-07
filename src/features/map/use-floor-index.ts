"use client";

import { useEffect, useState } from "react";
import type { FloorRecord } from "@/features/floor-alignment/floors";
import {
  footprintInfo,
  levelsByBuilding,
  wingFootprints,
  withWingFootprints,
  type FootprintInfo,
  type PlanSheet,
} from "./floor-plan-index";
import type { PlanWing } from "./floor-wings";

export type FloorPlan = Pick<FloorRecord, "building" | "floor" | "geojson" | "labeled"> &
  Partial<Pick<FloorRecord, "rooms" | "buildingName" | "sheet" | "width" | "height" | "corners">> & {
    geojson: string;
    /** Every sheet the plan is drawn on, with its corners (see levelsByBuilding). */
    sheets?: PlanSheet[];
    /** Unique within the building: "2", or "N2" / "S2" for a wing's level. */
    level: string;
    /** The wing this plan draws, in a building drawn on several footprints (Hatcher). */
    wing?: PlanWing | null;
    /** Every wing of the building; empty when it has one. */
    wings?: PlanWing[];
  };

async function loadFootprint(path: string): Promise<[string, FootprintInfo]> {
  try {
    const response = await fetch(path);
    return [path, response.ok ? footprintInfo(await response.json()) : { record: null, geometry: null }];
  } catch {
    return [path, { record: null, geometry: null }];
  }
}

// Floor plans the map can draw, by building slug, one plan per level. Read
// from public/floor-plans/index.json (scripts/mprint/pipeline.py writes it);
// only aligned floors with vector GeoJSON are included. A building drawn on
// several footprints (Hatcher's two wings) has one plan per wing and floor,
// and its footprints are read too, for FO's record numbers and polygons.
export function useFloorIndex() {
  const [index, setIndex] = useState<Map<string, FloorPlan[]>>(() => new Map());

  useEffect(() => {
    let cancelled = false;
    fetch("/floor-plans/index.json")
      .then((response) => (response.ok ? response.json() : { floors: [] }))
      .then(async ({ floors }: { floors: FloorRecord[] }) => {
        const plans = levelsByBuilding(floors);
        const footprints = new Map(await Promise.all(wingFootprints(plans).map(loadFootprint)));
        if (!cancelled) setIndex(withWingFootprints(plans, footprints));
      })
      .catch((error: unknown) => console.error("Floor plan index failed to load", error));
    return () => {
      cancelled = true;
    };
  }, []);

  return index;
}
