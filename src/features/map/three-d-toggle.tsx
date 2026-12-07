"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useControl, useMap } from "react-map-gl/maplibre";
import { Button } from "@/components/ui/button";
import { prefersReducedMotion } from "@/lib/settings/use-reduced-motion";
import { useMapState } from "./map-state";

// How far the 3D view tilts the map.
export const THREE_D_PITCH = 55;

// A "3D" toggle with the zoom and locate buttons. On, the map tilts and the
// buildings stand up (layers/three-d.tsx); off, it goes back to north-up and
// flat, as the floor plans are drawn.
export function ThreeDToggle() {
  const { threeD, setThreeD } = useMapState();
  const map = useMap().current?.getMap();
  const [container] = useState(() => {
    const element = document.createElement("div");
    element.className = "maplibregl-ctrl maplibregl-ctrl-group";
    return element;
  });
  useControl(
    () => ({
      onAdd: () => container,
      onRemove: () => container.remove(),
    }),
    { position: "top-right" },
  );

  const first = useRef(true);
  useEffect(() => {
    if (!map) return;
    // Only a change moves the camera, not mounting.
    if (first.current) {
      first.current = false;
      if (!threeD) return;
    }
    const duration = prefersReducedMotion() ? 0 : 700;
    if (threeD) {
      // deck.gl's controller takes the drags (three-d-camera.ts); loaded
      // with the 3D view, not the flat map.
      let detach: (() => void) | null = null;
      let cancelled = false;
      void import("./three-d-camera").then(({ attachDeckCamera }) => {
        if (cancelled) return;
        detach = attachDeckCamera(map);
        map.easeTo({ pitch: THREE_D_PITCH, duration });
      });
      return () => {
        cancelled = true;
        detach?.();
      };
    }
    // A drag or zoom can cut the ease short; north still has to end up up,
    // as nothing in the flat map can turn it back.
    const flatten = () => {
      map.setMaxPitch(0);
      if (map.getBearing() !== 0) map.jumpTo({ bearing: 0 });
    };
    map.once("moveend", flatten);
    map.easeTo({ pitch: 0, bearing: 0, duration });
    return () => {
      map.off("moveend", flatten);
    };
  }, [map, threeD]);

  return createPortal(
    // Colors come from campus-map.css, with the other map controls.
    <Button
      variant="ghost"
      size="icon"
      className="maplibregl-ctrl-three-d"
      aria-pressed={threeD}
      // A toggle: the label stays put and aria-pressed says whether it's on.
      title={threeD ? "Back to the flat map" : "Show buildings and floors in 3D"}
      aria-label="3D view"
      onClick={() => setThreeD(!threeD)}
    >
      <span aria-hidden="true">3D</span>
    </Button>,
    container,
  );
}
