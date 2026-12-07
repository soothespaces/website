"use client";

import { useSyncExternalStore } from "react";
import type { FindSpotMode } from "@/lib/ranking/find-spot";

// The last "Find me a spot" answer, shared by Home (which asks) and the space
// screen (which shows the result card). It lives in memory for this visit
// only: nothing is stored or sent.

export type FoundSpot = {
  slug: string;
  /** "Shapiro Library, Floor 2" for the announcement. */
  title: string;
  /** "Quiet, natural light, 4 min walk, open until 2 AM" */
  reason: string;
};

export type FindSession = {
  /** Changes on every new search, so the card re-announces. */
  id: number;
  mode: Exclude<FindSpotMode, "none">;
  picks: FoundSpot[];
  index: number;
};

let session: FindSession | null = null;
let nextId = 1;
const listeners = new Set<() => void>();

function publish(next: FindSession | null) {
  session = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return session;
}

function getServerSnapshot() {
  return null;
}

export function startFindSession(mode: FindSession["mode"], picks: FoundSpot[]): FindSession | null {
  if (picks.length === 0) {
    publish(null);
    return null;
  }
  const next: FindSession = { id: nextId++, mode, picks, index: 0 };
  publish(next);
  return next;
}

/** Moves to the next pick, wrapping to the first. Returns it. */
export function showNextPick(): FoundSpot | null {
  if (!session || session.picks.length === 0) return null;
  const index = (session.index + 1) % session.picks.length;
  publish({ ...session, index });
  return session.picks[index] ?? null;
}

/** The current session, for code outside render. */
export function getFindSession(): FindSession | null {
  return session;
}

export function endFindSession() {
  if (session) publish(null);
}

export function currentPick(value: FindSession | null): FoundSpot | null {
  if (!value) return null;
  return value.picks[value.index] ?? null;
}

export function useFindSession(): FindSession | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
