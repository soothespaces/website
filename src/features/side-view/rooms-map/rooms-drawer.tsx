"use client";

import { EmptyState, SkeletonRows } from "@/components/ui/feedback";
import { ErrorNote } from "@/components/ui/error-note";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Chip, ChipGroup } from "@/components/ui/chip-group";
import { DetailScreen } from "@/components/ui/detail-screen";
import { SlotTimeline } from "@/components/ui/slot-timeline";
import { rememberBooking } from "@/features/check-in/booking-memory";
import type { PanelScreenProps } from "@/features/side-view/registry";
import { normalizeRoomNumber, roomFloor, roomRouteId, sameRoom } from "@/features/map/layers/room-match";
import { levelLabel, needsWing, pickLevel } from "@/features/map/floor-wings";
import { useMapState } from "@/features/map/map-state";
import { useFloorLevelRooms } from "@/features/map/plan-levels";
import type { FloorPlan } from "@/features/map/use-floor-index";
import { useReducedMotion } from "@/lib/settings/use-reduced-motion";
import { cx } from "@/lib/cx";
import { type RoomSlot } from "@/lib/data/room-slots";
import { TimelineTicks } from "@/features/side-view/rooms/timeline-ticks";
import { useRoomsData } from "./rooms-data";
import { bookingRoomNumber, detroitSlots, roomAccessibleName, roomFooter, roomTitle, windowLabel } from "./room-copy";
import { detroitParts } from "@/lib/detroit";

const rowGrid = "grid grid-cols-[minmax(0,1fr)_minmax(7.5rem,46%)] items-center gap-x-3";

const NO_PLANS: FloorPlan[] = [];

function freeStart(room: RoomSlot, times: readonly { startsAt: string | null }[]): string | null {
  const index = room.slots?.findIndex((slot, i) => slot === "free" && times[i]?.startsAt) ?? -1;
  return index >= 0 ? (times[index]?.startsAt ?? null) : null;
}

function RoomMapRow({
  room,
  start,
  times,
  selected,
  selectedStart,
  onSelect,
  onSelectStart,
}: {
  room: RoomSlot;
  start: number;
  times: readonly { startsAt: string | null }[];
  selected: boolean;
  selectedStart: string | null;
  onSelect: () => void;
  onSelectStart: (startsAt: string) => void;
}) {
  const summaryId = useId();
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (!selected) return;
    document.getElementById(`rooms-map-row-${room.id}`)?.scrollIntoView({
      block: "nearest",
      behavior: reducedMotion ? "auto" : "smooth",
    });
  }, [selected, reducedMotion, room.id]);
  const free = room.status.startsWith("Free");
  return (
    <div id={`rooms-map-row-${room.id}`} className={cx("py-2", selected && "rounded-md bg-accent")}>
      <div className={rowGrid}>
        <Button
          variant="ghost"
          aria-current={selected ? "true" : undefined}
          aria-label={roomAccessibleName(room)}
          aria-describedby={room.slots ? summaryId : undefined}
          onClick={onSelect}
          className="h-auto min-h-11 w-full flex-col items-start justify-start gap-0.5 rounded-md px-2 py-1 text-left font-normal whitespace-normal"
        >
          <span className="font-medium">{roomTitle(room)}</span>
          <span className={cx("text-sm", free ? "text-foreground" : "text-muted-foreground")}>{room.status}</span>
        </Button>
        <SlotTimeline start={start} slots={room.slots} showTicks={false} summaryId={summaryId} />
      </div>
      {selected && room.slots ? (
        <div className="px-2 pt-2">
          <SlotTimeline
            start={start}
            slots={room.slots}
            showTicks={false}
            selectable
            starts={times.map((slot) => slot.startsAt)}
            selectedStart={selectedStart}
            onSelectStart={onSelectStart}
          />
        </div>
      ) : null}
    </div>
  );
}

// The rooms-map screen. Wide layouts show it in the side panel; phones show
// the same screen in the sheet over the map.
export function RoomsDrawer({ route }: PanelScreenProps) {
  const { data, floorPlans, plan: shownPlan, setRoomsMap, back } = useMapState();
  const { from, start, rooms, loaded, error } = useRoomsData();
  const [chosenStart, setChosenStart] = useState<string | null>(null);
  const times = detroitSlots(from);
  const mapRoute = route.kind === "rooms-map" ? route : null;
  const plans = mapRoute ? (floorPlans.get(mapRoute.slug) ?? NO_PLANS) : NO_PLANS;
  // Hatcher's floors have a north and a south wing, each its own plan.
  const levelRooms = useFloorLevelRooms(plans, mapRoute?.floor ?? null);
  useEffect(() => {
    if (route.kind !== "rooms-map") return;
    const list = floorPlans.get(route.slug);
    if (!list?.length || list.some((plan) => plan.floor === route.floor)) return;
    setRoomsMap({ floor: list[0]!.floor, wing: list[0]!.wing?.code ?? null });
  }, [route, floorPlans, setRoomsMap]);
  // A link or the room list names a floor but not its wing: pick the wing
  // that draws the selected room, else most of the floor's bookable rooms.
  useEffect(() => {
    if (route.kind !== "rooms-map" || route.wing) return;
    const list = floorPlans.get(route.slug) ?? [];
    if (!needsWing(list, { floor: route.floor }) || !levelRooms || !loaded) return;
    const wanted = route.roomId ? [route.roomId] : rooms.filter((room) => roomFloor(room) === route.floor).flatMap((room) => room.roomNumber ?? []);
    const chosen = pickLevel(list, { floor: route.floor, rooms: wanted }, levelRooms);
    if (chosen?.wing) setRoomsMap({ wing: chosen.wing.code });
  }, [route, floorPlans, levelRooms, loaded, rooms, setRoomsMap]);
  // Sixteen Hatcher levels scroll off a phone: keep the chosen one in view.
  const chipsRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();
  const chipKey = mapRoute ? `${mapRoute.slug}:${mapRoute.wing ?? ""}${mapRoute.floor}` : "";
  useEffect(() => {
    const chip = chipsRef.current?.querySelector<HTMLElement>("[role=radio][data-state=on]");
    const row = chip?.parentElement;
    if (!chip || !row || row.scrollWidth <= row.clientWidth) return;
    const chipBox = chip.getBoundingClientRect();
    const rowBox = row.getBoundingClientRect();
    const left = row.scrollLeft + chipBox.left - rowBox.left - (row.clientWidth - chipBox.width) / 2;
    row.scrollTo({ left: Math.max(0, left), behavior: reducedMotion ? "auto" : "smooth" });
  }, [chipKey, reducedMotion, plans]);
  if (route.kind !== "rooms-map") return null;
  const building = data.buildingsBySlug.get(route.slug);
  const place = building?.shortName || plans[0]?.buildingName || building?.name || "";
  const current =
    (route.wing ? pickLevel(plans, { floor: route.floor, wing: route.wing }) : null) ??
    (shownPlan && shownPlan.building === route.slug && shownPlan.floor === route.floor ? shownPlan : null);
  // On one wing's level, the rooms that wing draws, and any the floor's
  // plans don't draw at all (they're still on this floor).
  const drawnHere = current?.wing && levelRooms ? levelRooms.get(current.level) : null;
  const drawnAnywhere = drawnHere ? new Set([...levelRooms!.values()].flatMap((set) => [...set])) : null;
  const onFloor = rooms.filter((room) => {
    if (roomFloor(room) !== route.floor) return false;
    if (!drawnHere) return true;
    const key = normalizeRoomNumber(room.roomNumber);
    return !key || drawnHere.has(key) || !drawnAnywhere!.has(key);
  });
  const selected = rooms.find((room) => sameRoom(room, route.roomId)) ?? null;
  const selectedFree = selected ? freeStart(selected, times) : null;
  const chosen =
    selected?.slots &&
    times.some((slot, index) => slot.startsAt === chosenStart && selected.slots?.[index] === "free")
      ? chosenStart
      : selectedFree;
  const chosenSlot = times.find((slot) => slot.startsAt === chosen) ?? null;
  const label = windowLabel(detroitParts(from).minutes);

  return (
    <DetailScreen
      title={place ? `${place} rooms` : "Rooms"}
      backTo="Rooms"
      onBack={back}
      footer={
        <div className="flex items-center justify-between gap-3">
          <p className={selected ? "min-w-0 text-sm" : "min-w-0 text-sm text-muted-foreground"}>
            {selected ? roomFooter(selected) : "Pick a room on the map or in the list to book it."}
          </p>
          {selected?.bookingUrl ? (
            <Button asChild>
              <a
                href={selected.bookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  const roomNumber = bookingRoomNumber(selected);
                  if (!roomNumber || !chosenSlot?.startsAt || !chosenSlot.endsAt) return;
                  rememberBooking({
                    buildingSlug: route.slug,
                    roomNumber,
                    spaceId: selected.spaceId ?? null,
                    startsAt: chosenSlot.startsAt,
                    endsAt: chosenSlot.endsAt,
                    bookingUrl: selected.bookingUrl,
                    roomName: roomTitle(selected),
                  });
                }}
              >
                Book
              </a>
            </Button>
          ) : null}
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        {plans.length > 0 ? (
          <div ref={chipsRef}>
            <ChipGroup
              type="single"
              label="Floor"
              // One row that scrolls, so a last floor never wraps alone (DA-10).
              groupClassName="flex-nowrap overflow-x-auto py-1"
              value={current?.level ?? (plans.some((plan) => plan.wing) ? "" : String(route.floor))}
              onValueChange={(value) => {
                const picked = plans.find((plan) => plan.level === value);
                if (picked) setRoomsMap({ floor: picked.floor, wing: picked.wing?.code ?? null });
              }}
            >
              {plans.map((plan) => (
                <Chip key={plan.level} value={plan.level}>
                  {levelLabel(plan)}
                </Chip>
              ))}
            </ChipGroup>
          </div>
        ) : null}
        <section aria-labelledby="rooms-map-floor" className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <h2 id="rooms-map-floor" className="text-sm font-medium">
              {current ? levelLabel(current) : `Floor ${route.floor}`} rooms
            </h2>
            <span className="text-sm text-muted-foreground">{label}</span>
          </div>
          <ul className="flex gap-3 text-sm" aria-label="Legend">
            <li className="flex items-center gap-1.5">
              <span aria-hidden="true" className="slot-free inline-block size-3 rounded-sm bg-slot-free" />
              Free
            </li>
            <li className="flex items-center gap-1.5">
              <span aria-hidden="true" className="slot-booked inline-block size-3 rounded-sm bg-destructive" />
              Booked
            </li>
          </ul>
          <div className={rowGrid}>
            <span />
            <TimelineTicks every={2} start={start} />
          </div>
          {!loaded ? <SkeletonRows label="Loading rooms" rowClassName="h-12" /> : null}
          {error ? <ErrorNote message={error} /> : null}
          {loaded && !error && onFloor.length === 0 ? (
            <EmptyState compact title="No bookable rooms on this floor." />
          ) : null}
          <div className="flex flex-col">
            {onFloor.map((room) => {
              const id = roomRouteId(room);
              if (!id) return null;
              const isSelected = sameRoom(room, route.roomId);
              return (
                <RoomMapRow
                  key={room.id}
                  room={room}
                  start={start}
                  times={times}
                  selected={isSelected}
                  selectedStart={isSelected ? chosen : null}
                  onSelect={() => setRoomsMap({ roomId: id })}
                  onSelectStart={setChosenStart}
                />
              );
            })}
          </div>
        </section>
      </div>
    </DetailScreen>
  );
}
