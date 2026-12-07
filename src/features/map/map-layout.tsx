"use client";

import { useState, type ReactNode } from "react";
import { CheckInHost } from "@/features/check-in/check-in-host";
import { LocationPrompt } from "@/features/check-in/location-prompt";
import { FindSpotRequestBridge } from "@/features/find-spot/request-bridge";
import { panelRegistry } from "@/features/side-view/registry";
import { useMediaQuery } from "@/lib/use-media-query";
import { CampusMap } from "./lazy-campus-map";
import { MapDock } from "./map-dock";
import { MapExplorer } from "./map-explorer";
import { WIDE_QUERY } from "./map-layout-config";
import { MapSearchBar } from "./map-search-bar";
import { MapSearchScreen } from "./map-search-screen";
import { MapSheet } from "./map-sheet";
import "./map-layout.css";
import { MapStateProvider, useMapState } from "./map-state";

// The map page, laid out like a maps app. Wide screens: a dock on the left
// (search and a compact list) beside the map. Phones: a floating search bar
// that opens full-screen search, and a sheet for what's selected. All of
// them share one useMapState().
export function MapLayout() {
  const wide = useMediaQuery(WIDE_QUERY);
  const [searching, setSearching] = useState(false);

  return (
    <MapStateProvider>
      <CheckInHost>
        <FindSpotRequestBridge />
        <div className="flex h-full min-h-0 flex-1">
          <MapDock />
          <MapColumn>
            <CampusMap>
              <MapExplorer />
            </CampusMap>
            <MapSearchBar open={searching && !wide} onOpen={() => setSearching(true)} />
            {/* Before the sheet, so an expanded sheet covers it and makes it
                inert along with the map (QA-008). */}
            <LocationPrompt />
            <MapSheet />
          </MapColumn>
        </div>
        {/* Widening the window while searching leaves the dock to do the job. */}
        <MapSearchScreen open={searching && !wide} onOpenChange={setSearching} />
      </CheckInHost>
    </MapStateProvider>
  );
}

// The map beside the dock, or under the phone sheet. It says how tall the
// sheet's peek is and whether the phone search bar is up (--map-sheet-peek
// and --map-overlay-top in map-layout.css), so the sheet, the legends and
// the Layers list agree on the room between them.
function MapColumn({ children }: { children: ReactNode }) {
  const { route } = useMapState();
  // <MapSearchBar> hides itself while Home is open.
  const searchBar = !(route.kind === "home" && panelRegistry.home);
  return (
    <div
      data-map-column=""
      data-sheet-peek={route.kind === "rooms-map" ? "tall" : undefined}
      data-search-bar={searchBar ? "" : undefined}
      className="relative min-w-0 flex-1"
    >
      {children}
    </div>
  );
}
