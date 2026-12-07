"use client";

import { useEffect, useMemo, useState } from "react";
import { featuresForLevel, needsWing, plansOnFloor, roomsOnLevel, type LevelRequest } from "./floor-wings";
import type { FloorPlan } from "./use-floor-index";

export type PlanFeature = {
  type?: string;
  properties?: Record<string, unknown>;
  geometry?: { type?: string; coordinates?: unknown };
};

const features = new Map<string, Promise<PlanFeature[]>>();

/** A floor's GeoJSON features, fetched once per URL. */
export function loadPlanFeatures(url: string): Promise<PlanFeature[]> {
  let pending = features.get(url);
  if (!pending) {
    pending = fetch(url)
      .then((response) => {
        if (!response.ok) throw new Error(`${url}: ${response.status}`);
        return response.json() as Promise<{ features?: PlanFeature[] }>;
      })
      .then((collection) => collection.features ?? []);
    pending.catch(() => features.delete(url));
    features.set(url, pending);
  }
  return pending;
}

/** The features one plan draws: its wing's, when the floor's GeoJSON holds several. */
export async function loadLevelFeatures(plan: FloorPlan): Promise<PlanFeature[]> {
  return featuresForLevel(await loadPlanFeatures(plan.geojson), plan);
}

/**
 * Room numbers drawn on each wing's level of a floor, by level id, when the
 * request has to choose between wings and has rooms to choose by. Null
 * while loading or when there is nothing to choose; an empty map if the
 * floor could not be read.
 */
export function useLevelRooms(
  plans: readonly FloorPlan[] | undefined,
  request: LevelRequest | null,
): ReadonlyMap<string, ReadonlySet<string>> | null {
  const wanted = Boolean(plans && request && needsWing(plans, request) && request.rooms?.length);
  return useFloorLevelRooms(wanted ? plans : undefined, request?.floor ?? null);
}

/**
 * Room numbers drawn on each wing's level of a floor, by level id, whenever
 * the floor has several wings. Null while loading or with one wing.
 */
export function useFloorLevelRooms(
  plans: readonly FloorPlan[] | undefined,
  floor: number | null,
): ReadonlyMap<string, ReadonlySet<string>> | null {
  const candidates = useMemo(() => {
    const onFloor = plans ? plansOnFloor(plans, floor) : [];
    return onFloor.length > 1 ? onFloor : [];
  }, [plans, floor]);
  const key = candidates
    .map((plan) => `${plan.building}:${plan.level}:${plan.geojson}:${plan.wing?.geometry ? "split" : ""}`)
    .join("|");
  const [state, setState] = useState<{ key: string; rooms: Map<string, Set<string>> } | null>(null);
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    Promise.all(
      candidates.map(async (plan) => [plan.level, roomsOnLevel(await loadLevelFeatures(plan))] as const),
    )
      .then((entries) => {
        if (!cancelled) setState({ key, rooms: new Map(entries) });
      })
      .catch((error: unknown) => {
        console.error("Floor plan rooms failed to load", error);
        if (!cancelled) setState({ key, rooms: new Map() });
      });
    return () => {
      cancelled = true;
    };
    // `key` names the candidates.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!key) return null;
  return state?.key === key ? state.rooms : null;
}
