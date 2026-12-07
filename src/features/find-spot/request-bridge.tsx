"use client";

import { useEffect, useRef } from "react";
import { useMapState } from "@/features/map/map-state";
import { watchFindSpotRequests } from "./request";

// On the map: when "Find me a spot now" is asked from elsewhere (the welcome
// tour), clear a typed search and go back to Home so its button is on
// screen to take the request.
export function FindSpotRequestBridge() {
  const { search, clear } = useMapState();
  const latest = useRef({ setQuery: search.setQuery, clear });
  useEffect(() => {
    latest.current = { setQuery: search.setQuery, clear };
  }, [search.setQuery, clear]);

  useEffect(
    () =>
      watchFindSpotRequests(() => {
        latest.current.setQuery("");
        latest.current.clear();
      }),
    [],
  );
  return null;
}
