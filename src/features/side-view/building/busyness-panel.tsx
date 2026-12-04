"use client";

import { venueLabel, type BusynessPlace } from "@/features/map/busyness-places";
import { usePopularTimes } from "@/lib/data/popular-times";
import { BusySection } from "../hours/busy-section";
import { BuildingHeader } from "./header";

// A public library or cafe. Name, address, and a typical Google curve when
// one is stored. Hours, noise, light, seating, and access stay off the page.
export function BusynessPanel({
  place,
  onBack,
  onClose,
}: {
  place: BusynessPlace;
  onBack: () => void;
  onClose: () => void;
}) {
  const popular = usePopularTimes(place.slug);
  const kind = venueLabel(place.venue);
  const where = place.venue === "library" ? "a public library" : "a cafe";

  return (
    <div data-detail-scroll="" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-1 pb-6">
      <BuildingHeader slug={place.slug} name={place.shortName} onBack={onBack} onClose={onClose} onOpenPhotos={() => {}} />
      <div className="flex flex-col gap-1 px-1">
        <p className="text-sm text-muted-foreground">{kind}</p>
        <h2 className="text-2xl break-words">{place.shortName}</h2>
        <p className="text-sm text-muted-foreground">{place.address}</p>
      </div>
      <div className="flex flex-col gap-2 px-1 text-sm">
        <p>
          This is {where} in Ann Arbor. It is not a University of Michigan building, and it has no floor plan here.
        </p>
        <p>
          Hours, noise, light, seating, and access are not listed. A chart, when Google Maps has a usual crowd level
          for the whole place, is labeled &ldquo;Typical busyness from Google Maps.&rdquo;
        </p>
        {popular.loaded && !popular.times && !popular.error ? (
          <p className="text-muted-foreground">Google Maps has no typical busyness curve for this place, so none is shown.</p>
        ) : null}
      </div>
      <BusySection buildingSlug={place.slug} />
    </div>
  );
}
