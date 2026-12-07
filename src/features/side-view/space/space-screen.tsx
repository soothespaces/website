"use client";

import { useEffect, useId, type KeyboardEvent } from "react";
import { Skeleton } from "@/components/ui/feedback";
import { FindSpotCard } from "@/features/find-spot";
import { wingInName } from "@/features/map/floor-wings";
import { useMapState } from "@/features/map/map-state";
import type { PanelRoute } from "@/features/side-view/panel-route";
import type { SpaceListDensity } from "@/features/spaces";
import type { AttributeSpace } from "@/lib/data/attributes";
import type { SpaceDetail } from "./detail";
import { floorsForPrinters, locationFloors } from "./detail";
import { CheckInCard } from "./check-in-card";
import { FloorPlanCard } from "./floor-plan-card";
import {
  buildingDisplayName,
  floorPlanSubtitle,
  heroPhoto,
  isBlockedPhoto,
  photoCountLabel,
  placeLine,
  spaceBackLabel,
  spaceParagraph,
  spacePhotosRoute,
  visiblePhotoCount,
  whatsHereLabels,
} from "./format";
import { SpaceHeading, SpaceToolbar, type SpaceHeaderBuilding } from "./header";
import { SpaceHero } from "./hero";
import { useSpaceDetail } from "./use-space-detail";
import { WhatItsLike, useWhatItsLikeRows } from "./what-its-like";
import { WhatsHere } from "./whats-here";

function attributesOf(space: SpaceDetail): AttributeSpace {
  return {
    noiseLevel: space.noiseLevel,
    lightLevel: space.lightLevel,
    features: space.features,
    capacity: space.capacity,
    source: space.source,
    sourceUrl: space.spaceSourceUrl,
    editedFields: space.editedFields,
    // Open vs enclosed waits on BK2. Leave this unset so the setting row
    // shows seating text only.
  };
}

function roomsOnFloor(locations: readonly { floor: number; roomNumber: string | null }[], floor: number | null): string[] {
  return locations.flatMap((location) => (location.floor === floor && location.roomNumber ? [location.roomNumber] : []));
}

function Note({ children }: { children: string }) {
  return (
    <p role="status" className="px-1 text-sm text-muted-foreground">
      {children}
    </p>
  );
}

export function SpaceScreen({ route }: { route: PanelRoute; density: SpaceListDensity }) {
  const slug = route.kind === "space" ? route.id : null;
  const titleId = useId();
  const { data, stack, canGoBack, back, clear, push, reset, setFloor, setHighlight, floorPlans } = useMapState();
  const detail = useSpaceDetail(slug);
  const listed = slug ? (data.spaces.find((space) => space.slug === slug) ?? null) : null;
  const record = detail.space;
  const rows = useWhatItsLikeRows(
    record
      ? {
          id: record.id,
          buildingSlug: record.building?.slug ?? listed?.building?.slug ?? null,
          floors: floorsForPrinters(record),
          attributes: attributesOf(record),
        }
      : null,
  );

  // A pasted space link has nothing under it. Back goes to the space's
  // building, the screen it would have come from (QA-061); Close still clears.
  const home = record?.building ?? listed?.building ?? null;
  const onBack = () => {
    if (canGoBack) back();
    else if (home) {
      const known = data.buildingsBySlug.get(home.slug);
      reset({ kind: "building", slug: home.slug, recordNumber: known?.recordNumber ?? null, name: home.name });
    } else clear();
  };
  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    event.preventDefault();
    event.stopPropagation();
    onBack();
  }

  // The map opens on the space's own floor, not the building's first plan
  // (QA-082). The Space board has no floor switcher; the building has one.
  const recordSlug = record?.slug ?? null;
  // A space with no placed rooms still opens on the floor it lists
  // (Hatcher's Floor 6 spaces).
  const spaceFloor = record ? (locationFloors(record.locations)[0] ?? record.floor ?? null) : null;
  const homePlans = home ? floorPlans.get(home.slug) : undefined;
  const hasSpacePlan = spaceFloor != null && Boolean(homePlans?.some((plan) => plan.floor === spaceFloor));
  // Where a floor has several wings (Hatcher North and South), the space's
  // rooms on it pick the wing; with none, a wing its name says.
  const spaceRooms = record ? roomsOnFloor(record.locations, spaceFloor).join("|") : "";
  const namedWing = spaceRooms ? null : wingInName(record?.name, homePlans?.[0]?.wings);
  // No floor at all ("Hatcher South Open Carrels" is on several): open on
  // the lowest level of the wing its name says.
  const wingFloor =
    spaceFloor == null && namedWing ? (homePlans?.find((plan) => plan.wing?.code === namedWing)?.floor ?? null) : null;
  useEffect(() => {
    if (!recordSlug) return;
    if (hasSpacePlan) setFloor(spaceFloor, { rooms: spaceRooms ? spaceRooms.split("|") : [], wing: namedWing });
    else if (wingFloor != null) setFloor(wingFloor, { wing: namedWing });
  }, [recordSlug, hasSpacePlan, spaceFloor, spaceRooms, namedWing, wingFloor, setFloor]);
  // Its tagged rooms are picked out on that floor as soon as it opens; no
  // need to press "Show on the floor plan" first.
  const homeSlug = home?.slug ?? null;
  useEffect(() => {
    if (!recordSlug || !homeSlug || !hasSpacePlan || spaceFloor == null || !spaceRooms) return;
    setHighlight({ building: homeSlug, floor: spaceFloor, rooms: spaceRooms.split("|") });
    return () => setHighlight(null);
  }, [recordSlug, homeSlug, hasSpacePlan, spaceFloor, spaceRooms, setHighlight]);

  if (route.kind !== "space") return null;

  if (!listed && !record) {
    if (detail.error) {
      return (
        <section onKeyDown={onKeyDown}>
          <Note>{detail.error}</Note>
        </section>
      );
    }
    if (data.loaded && detail.loaded) {
      return (
        <section onKeyDown={onKeyDown}>
          <Note>This space isn’t listed.</Note>
        </section>
      );
    }
    return (
      <section onKeyDown={onKeyDown} className="flex flex-col gap-3 px-1">
        <div role="status">
          <span className="sr-only">Loading…</span>
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="aspect-[4/3] w-full rounded-xl" />
        </div>
      </section>
    );
  }

  // The building link sits above the title, so the title is just where it
  // is inside: "Floor 2 · Computing". Spaces without one keep their full name.
  const shortName = record ? record.shortName : (listed?.short_name?.trim() || null);
  const name = shortName ?? record?.name ?? listed?.name ?? "";
  const building: SpaceHeaderBuilding | null =
    record?.building ??
    (listed?.building
      ? {
          slug: listed.building.slug,
          name: listed.building.name,
          shortName: listed.building.short_name?.trim() || null,
          lat: listed.building.lat,
          lng: listed.building.lng,
        }
      : null);
  const paragraph = spaceParagraph(record?.summary ?? listed?.summary, record?.description);
  const features = record?.features ?? listed?.features ?? [];
  const showsLibraryPhoto = Boolean(record?.imageUrl && !isBlockedPhoto({ sourceUrl: record.imageUrl }));
  const photo = record ? heroPhoto(record) : null;
  const photoLabel = record ? photoCountLabel(visiblePhotoCount(record.photoCount, showsLibraryPhoto)) : null;
  // The short name already says the floor, and the building is the link above.
  const locationLine = shortName
    ? null
    : placeLine(buildingDisplayName(building), record?.floorLabel ?? listed?.floor_label ?? null);
  const placedFloors = record ? locationFloors(record.locations) : [];
  const floorSubtitle = record ? floorPlanSubtitle(placedFloors) : null;
  const parent = stack.at(-2);
  const onPhotos =
    record && building && photoLabel ? () => push(spacePhotosRoute(building.slug, record.slug)) : null;
  const onShowFloor =
    record && placedFloors.length > 0
      ? () => {
          const first = placedFloors[0] ?? null;
          setFloor(first, { rooms: roomsOnFloor(record.locations, first) });
        }
      : null;

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={!detail.loaded}
      onKeyDown={onKeyDown}
      data-detail-scroll=""
      className="flex min-h-0 min-w-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-1 pb-2"
    >
      <SpaceToolbar
        name={[buildingDisplayName(building), name].filter(Boolean).join(", ")}
        spaceId={record?.id ?? null}
        backLabel={spaceBackLabel(parent ?? (building ? { kind: "building", slug: building.slug } : undefined), buildingDisplayName(building))}
        onBack={onBack}
      />
      <FindSpotCard slug={route.id} />
      {!detail.loaded ? (
        <div role="status">
          <span className="sr-only">Loading photo…</span>
          <Skeleton className="aspect-[4/3] w-full rounded-xl" />
        </div>
      ) : (
        <SpaceHero photo={photo} photoLabel={photoLabel} onPhotos={onPhotos} />
      )}
      <SpaceHeading
        titleId={titleId}
        name={name}
        noiseLevel={record?.noiseLevel ?? listed?.noise_level ?? null}
        lat={record?.lat ?? listed?.lat ?? null}
        lng={record?.lng ?? listed?.lng ?? null}
        building={building}
        locationLine={locationLine}
        hoursTarget={detail.loaded ? { buildingSlug: building?.slug ?? null, spaceId: record?.id ?? null } : null}
      />
      {paragraph ? <p className="text-sm whitespace-pre-line">{paragraph}</p> : null}
      <WhatItsLike rows={rows} />
      <CheckInCard spaceSlug={route.id} spaceId={record?.id} />
      <WhatsHere labels={whatsHereLabels(features, rows?.map((row) => row.id) ?? null)} />
      {floorSubtitle ? <FloorPlanCard subtitle={floorSubtitle} onShow={onShowFloor} /> : null}
    </section>
  );
}
