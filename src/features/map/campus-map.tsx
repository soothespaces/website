"use client";

import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { ReactNode } from "react";
import Map, { AttributionControl, GeolocateControl, NavigationControl, ScaleControl } from "react-map-gl/maplibre";
import { rememberFix } from "@/lib/location/store";
import { useReducedMotion } from "@/lib/settings/use-reduced-motion";
import { useMediaQuery } from "@/lib/use-media-query";
import { useResolvedTheme } from "@/lib/use-resolved-theme";
import { WIDE_QUERY } from "./map-layout-config";
import {
  CAMPUS_BOUNDS,
  CAMPUS_INITIAL_VIEW,
  CAMPUS_MAP_ID,
  CAMPUS_MAX_ZOOM,
  CAMPUS_MIN_ZOOM,
  mapStyleUrl,
} from "./config";
import "./campus-map.css";
import { CollapsedCredit } from "./collapsed-credit";
import { LayerSlots } from "./slots";
import { ThreeDToggle } from "./three-d-toggle";

// The campus base map. Changing theme swaps the whole style, which drops
// anything added imperatively with map.addSource/addLayer. Add sources,
// layers and markers as react-map-gl children instead (<Source>, <Layer>,
// <Marker>); those are re-applied after every style change. Give each layer
// a beforeId from SLOTS so it lands in the right band (see ./slots).
export default function CampusMap({ children }: { children?: ReactNode }) {
  const theme = useResolvedTheme();
  const reducedMotion = useReducedMotion();
  const wide = useMediaQuery(WIDE_QUERY);

  return (
    <div data-map-theme={theme} className="absolute inset-0 bg-muted">
      <Map
        id={CAMPUS_MAP_ID}
        mapLib={maplibregl}
        mapStyle={mapStyleUrl(theme)}
        initialViewState={CAMPUS_INITIAL_VIEW}
        fadeDuration={reducedMotion ? 0 : 300}
        minZoom={CAMPUS_MIN_ZOOM}
        maxZoom={CAMPUS_MAX_ZOOM}
        maxBounds={CAMPUS_BOUNDS}
        // North stays up: a rotating or tilting map is disorienting, and
        // the floor-plan overlay is aligned to a north-up view. The 3D
        // button turns tilting and turning on (<ThreeDToggle>).
        dragRotate={false}
        // Mouse tilting only works when this is set from the start; with
        // dragRotate off and maxPitch 0 it does nothing until 3D is on.
        pitchWithRotate
        touchPitch={false}
        maxPitch={0}
        onLoad={(event) => {
          const map = event.target;
          // The basemap's missing-sprite stand-in must not claim images the
          // floor plan registers itself (stripes, printer markers). A 1px
          // stand-in would stick after a theme change, when images are wiped
          // and the layers ask for them again.
          const owned = new Set([
            "bookable-stripes",
            "printer-marker",
            "noise-bars-1",
            "noise-bars-2",
            "noise-bars-3",
            "noise-bars-4",
            "room-booked-hatch",
            "not-study-cross",
          ]);
          map.touchZoomRotate.disableRotation();
          map.keyboard.disableRotation();
          // Some styles reference sprite images they don't ship (OpenFreeMap's
          // "wood-pattern"); a blank stand-in keeps the console quiet.
          map.on("styleimagemissing", ({ id }) => {
            if (owned.has(id) || map.hasImage(id)) return;
            map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
          });
        }}
        locale={{ "Map.Title": "Campus map" }}
        style={{ width: "100%", height: "100%" }}
        attributionControl={false}
      >
        <NavigationControl position="top-right" showCompass={false} />
        <GeolocateControl
          position="top-right"
          onGeolocate={(event) => {
            rememberFix(
              { latitude: event.coords.latitude, longitude: event.coords.longitude },
              event.coords.accuracy,
            );
          }}
        />
        {/* On phones the sheet covers the bottom of the map, so the credits
            sit under the zoom and locate buttons instead (QA-016). */}
        <AttributionControl key={wide ? "wide" : "phone"} position={wide ? "bottom-right" : "top-right"} compact={!wide} />
        {wide ? null : <CollapsedCredit key="phone-credit" />}
        <ThreeDToggle />
        <ScaleControl position="bottom-left" />
        <LayerSlots />
        {children}
      </Map>
    </div>
  );
}
