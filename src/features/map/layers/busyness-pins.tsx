"use client";

import { Marker } from "react-map-gl/maplibre";
import { Button } from "@/components/ui/button";
import { venueLabel, type BusynessPlace, type BusynessVenue } from "../busyness-places";
import { useMapZoom } from "../use-map-zoom";

// Outlined marks, not the filled study-space dots, so a public library or
// cafe reads as a place that is not part of the University. The word is
// added once the map is close enough that neighboring cafes do not stack.
export function BusynessPins({
  places,
  selectedSlug,
  onSelect,
}: {
  places: readonly BusynessPlace[];
  selectedSlug: string | null;
  onSelect: (place: BusynessPlace) => void;
}) {
  const zoom = useMapZoom();
  return places.map((place) => {
    const selected = place.slug === selectedSlug;
    const named = selected || zoom >= 15;
    const kind = venueLabel(place.venue);
    return (
      <Marker
        key={place.slug}
        longitude={place.lng}
        latitude={place.lat}
        anchor="center"
        style={{ zIndex: selected ? 2 : 1 }}
      >
        <Button
          variant="ghost"
          aria-label={`${place.shortName}, ${kind}, not a U-M location`}
          aria-pressed={selected}
          onClick={(event) => {
            event.stopPropagation();
            onSelect(place);
          }}
          className={`h-11 border-2 border-foreground bg-card text-xs font-semibold text-foreground shadow-sm hover:bg-card active:bg-card ${
            named ? "w-auto gap-1.5 rounded-full px-2.5" : "w-11 rounded-full p-0"
          } ${selected ? "ring-2 ring-foreground ring-offset-2 ring-offset-card" : ""}`}
        >
          <VenueMark venue={place.venue} />
          {named ? (place.venue === "library" ? "Library" : "Cafe") : <span className="sr-only">{kind}</span>}
        </Button>
      </Marker>
    );
  });
}

function VenueMark({ venue }: { venue: BusynessVenue }) {
  const shared = "size-3 shrink-0 border-2 border-foreground bg-card";
  if (venue === "library") return <span aria-hidden="true" className={`${shared} rotate-45`} />;
  return <span aria-hidden="true" className={`${shared} rounded-full`} />;
}
