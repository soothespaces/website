"use client";

import { useEffect, useRef } from "react";
import { useToast } from "@/components/ui/toast";
import { useMapState } from "@/features/map/map-state";
import { armFindSpotRequest, watchFindSpotRequests } from "./request";

// On the map: when "Find me a spot now" is asked from elsewhere (the welcome
// tour), clear a typed search and go back to Home so its button is on
// screen to take the request. If it still can't run in time, say so.
export function FindSpotRequestBridge() {
  const { search, clear } = useMapState();
  const toast = useToast();
  const latest = useRef({ setQuery: search.setQuery, clear, toast });
  useEffect(() => {
    latest.current = { setQuery: search.setQuery, clear, toast };
  }, [search.setQuery, clear, toast]);

  useEffect(() => {
    let disarm = () => {};
    const stop = watchFindSpotRequests(() => {
      latest.current.setQuery("");
      latest.current.clear();
      disarm();
      disarm = armFindSpotRequest(() =>
        latest.current.toast({
          title: "Couldn’t pick a spot yet",
          description: "The map took too long to load. Tap Find me a spot now to try again.",
          announce: "status",
        }),
      );
    });
    return () => {
      stop();
      disarm();
    };
  }, []);
  return null;
}
