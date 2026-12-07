"use client";

import { useSyncExternalStore } from "react";
import { CLOSED_TOUR, tourReducer, type TourAction, type TourOrigin, type TourState } from "./tour";

// One tour for the whole app. The host in the root layout renders it;
// Preferences opens it again. In memory only: whether it has been done is
// saved in settings (`onboarding`), not here.

let state: TourState = CLOSED_TOUR;
// What had focus when the tour opened (the replay button), so closing can
// put it back. The tour unmounts on close, so Radix can't do this itself.
let opener: HTMLElement | null = null;
const listeners = new Set<() => void>();

export function dispatchTour(action: TourAction) {
  const next = tourReducer(state, action);
  if (next === state) return;
  state = next;
  for (const listener of listeners) listener();
}

export function openTour(origin: TourOrigin) {
  if (!state.open) {
    const active = document.activeElement;
    opener = active instanceof HTMLElement && active !== document.body ? active : null;
  }
  dispatchTour({ type: "start", origin });
}

/** Closes the tour and returns focus to what opened it, if that is still on the page. */
export function closeTour() {
  const target = opener;
  opener = null;
  dispatchTour({ type: "close" });
  if (target) requestAnimationFrame(() => {
    if (target.isConnected) target.focus();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useTour(): TourState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => CLOSED_TOUR,
  );
}
