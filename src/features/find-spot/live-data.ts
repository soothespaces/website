"use client";

import { parseAvailabilityResult, type AvailabilityResult } from "@/lib/data/libcal";
import { readAll } from "@/lib/data/read-all";
import { detroitParts } from "@/lib/detroit";
import { getSnapshot, subscribe, type LocationFix } from "@/lib/location/store";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseEnv } from "@/lib/supabase/env";
import type { RoomRow } from "./candidates";

// The reads "Find me a spot" adds on top of Home's catalog. Each is optional:
// a slow or failed read resolves to null and the pick goes ahead without it.

const UNAVAILABLE: AvailabilityResult = { status: "unavailable" };

/** Each building's typical busyness for this weekday and hour (0–100). */
export async function loadBusynessNow(now: Date): Promise<Map<string, number> | null> {
  if (!getSupabaseEnv()) return null;
  const supabase = createClient();
  const { weekday, hour } = detroitParts(now);
  const rows = await readAll<{ building_slug: string; busyness: number }>((from, to) =>
    supabase
      .from("building_popular_times")
      .select("building_slug, busyness")
      .eq("weekday", weekday)
      .eq("hour", hour)
      .order("building_slug")
      .range(from, to),
  );
  const map = new Map<string, number>();
  for (const row of rows) {
    if (Number.isFinite(row.busyness)) map.set(row.building_slug, row.busyness);
  }
  return map;
}

/** Listed LibCal study rooms with their capacity. */
export async function loadRoomRows(): Promise<RoomRow[] | null> {
  if (!getSupabaseEnv()) return null;
  const supabase = createClient();
  const rows = await readAll<{
    building_slug: string | null;
    space_id: string | null;
    libcal_item_id: number;
    capacity: number | null;
  }>((from, to) =>
    supabase
      .from("bookable_items")
      .select("building_slug, space_id, libcal_item_id, capacity")
      .eq("is_listed", true)
      .eq("kind", "space")
      .order("instance")
      .order("libcal_item_id")
      .range(from, to),
  );
  return rows.map((row) => ({
    buildingSlug: row.building_slug,
    spaceId: row.space_id,
    libcalItemId: row.libcal_item_id,
    capacity: row.capacity,
  }));
}

/** Today's bookings for one building, through our own route (ADR 0008). */
export async function loadAvailability(buildingSlug: string): Promise<AvailabilityResult> {
  const response = await fetch(`/api/rooms/availability?buildingSlug=${encodeURIComponent(buildingSlug)}`);
  if (!response.ok) return UNAVAILABLE;
  return parseAvailabilityResult(await response.json());
}

/**
 * The position when location is already allowed, waiting up to `ms` for a
 * first fix. Never asks for permission: without it the pick has no walk times.
 */
export function waitForFix(ms: number): Promise<LocationFix | null> {
  const now = getSnapshot();
  if (now.fix) return Promise.resolve(now.fix);
  if (now.permission !== "granted") return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    const finish = (fix: LocationFix | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      unsubscribe();
      resolve(fix);
    };
    const unsubscribe = subscribe(() => {
      const snap = getSnapshot();
      if (snap.fix) finish(snap.fix);
      else if (snap.permission === "denied") finish(null);
    });
    const timer = setTimeout(() => finish(null), ms);
  });
}
