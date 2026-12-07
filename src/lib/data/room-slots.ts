"use client";

import { useEffect, useMemo, useState } from "react";
import { daysBetween, detroitParts, formatClock } from "@/lib/detroit";
import { createClient } from "@/lib/supabase/client";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { isUnavailable, parseAvailabilityResult, type AvailabilityResult } from "./libcal";
import { readAll } from "./read-all";

export const SLOT_COUNT = 8;
export const SLOT_MINUTES = 30;

export type SlotState = "free" | "booked";

export type RoomSlot = {
  id: string;
  name: string;
  roomNumber: string | null;
  floor: number | null;
  capacity: number | null;
  kind: "bookable" | "classroom";
  bookingUrl?: string;
  /** Space this LibCal room is linked to, when bookable_items has one. */
  spaceId?: string;
  /** Null when LibCal couldn't be read. Classrooms always have slots. */
  slots: SlotState[] | null;
  status: string;
  /** Class meeting now, when this room is a classroom and a course is known. */
  currentCourse?: string;
  /** Next class today, when this room is a classroom and one is still ahead. */
  nextCourse?: string;
};

export type SlotBooking = { start: number; end: number };

export type BookableRoomInput = {
  instance: string;
  libcalItemId: number;
  name: string;
  roomNumber: string | null;
  floor: number | null;
  capacity: number | null;
  bookingUrl: string;
  spaceId?: string | null;
};

export type ClassroomRoomInput = {
  roomCode: string;
  roomNumber: string;
  floor: number | null;
  capacity: number | null;
  /** Meeting clock times on the window's Detroit date, "HH:MM:SS". */
  meetings: { starts: string; ends: string; course?: string }[];
};

/** Half-hour the eight-slot window starts on, in minutes from Detroit midnight. */
export function slotWindowStart(from: Date): number {
  return Math.floor(detroitParts(from).minutes / SLOT_MINUTES) * SLOT_MINUTES;
}

/** "2026-10-21 20:15:00" or "20:15:00" → minutes from midnight of `date`. */
export function minutesFrom(value: string, date: string): number | null {
  const stamped = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})/.exec(value);
  if (stamped) {
    return daysBetween(date, stamped[1]!) * 1440 + Number(stamped[2]) * 60 + Number(stamped[3]);
  }
  const clock = /^(\d{2}):(\d{2})/.exec(value);
  if (!clock) return null;
  return Number(clock[1]) * 60 + Number(clock[2]);
}

export function floorFromLabel(label: string | null): number | null {
  if (!label) return null;
  const match = label.match(/-?\d+/);
  if (match) return Number(match[0]);
  // MClassrooms marks ground and basement floors with a letter. Both are
  // floor 0 on the floor plans (East Quad's lower level, Mason Hall's ground).
  const letter = label.trim().toUpperCase();
  return letter === "G" || letter === "B" ? 0 : null;
}

/**
 * A classroom's floor from its room number, for rooms MClassrooms gives no
 * floor (or doesn't list): "2163" and "506" are floors 2 and 5, "0420" and
 * "G026" the ground or basement, "B423" a basement. Blau and Ross put a
 * building letter before four digits ("B1560", "R0210"), which is that
 * floor. Names such as "AUD A" or "STUDIO 1" have no floor.
 */
export function floorFromRoomNumber(roomNumber: string | null | undefined): number | null {
  const number = roomNumber?.trim().toUpperCase() ?? "";
  if (/^[GB]\d{2,3}[A-Z]?$/.test(number)) return 0;
  const match = number.match(/^[A-Z]?(\d)\d{2,3}[A-Z]?$/);
  return match ? Number(match[1]) : null;
}

/** Digits and letters only, so the Registrar's "1303" and MClassrooms' "1303 " are one room. */
function roomKey(roomNumber: string | null | undefined): string {
  return (roomNumber ?? "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

function slotsFor(bookings: readonly SlotBooking[], start: number): SlotState[] {
  return Array.from({ length: SLOT_COUNT }, (_, index) => {
    const slotStart = start + index * SLOT_MINUTES;
    const slotEnd = slotStart + SLOT_MINUTES;
    const booked = bookings.some((booking) => booking.start < slotEnd && booking.end > slotStart);
    return booked ? "booked" : "free";
  });
}

/** Join half-hour cells that touch, so 8:00–8:30 and 8:30–9:00 are one booking until 9. */
export function mergeBookings(bookings: readonly SlotBooking[]): SlotBooking[] {
  const sorted = [...bookings].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged: SlotBooking[] = [];
  for (const booking of sorted) {
    const last = merged.at(-1);
    if (last && booking.start <= last.end) last.end = Math.max(last.end, booking.end);
    else merged.push({ start: booking.start, end: booking.end });
  }
  return merged;
}

/** Status at `at` (minutes from midnight). Never says "available". */
export function statusAt(bookings: readonly SlotBooking[], at: number): string {
  const merged = mergeBookings(bookings);
  const covering = merged.find((booking) => booking.start <= at && booking.end > at);
  if (covering) return `Booked until ${formatClock(covering.end)}`;
  const upcoming = merged.find((booking) => booking.start > at && booking.start < 1440);
  if (upcoming) return `Free until ${formatClock(upcoming.start)}`;
  return "Free for the rest of the day";
}

function presentRoom(room: RoomSlot & { bookings?: SlotBooking[] }): RoomSlot {
  return {
    id: room.id,
    name: room.name,
    roomNumber: room.roomNumber,
    floor: room.floor,
    capacity: room.capacity,
    kind: room.kind,
    ...(room.bookingUrl ? { bookingUrl: room.bookingUrl } : {}),
    ...(room.spaceId ? { spaceId: room.spaceId } : {}),
    slots: room.slots,
    status: room.status,
    ...(room.currentCourse ? { currentCourse: room.currentCourse } : {}),
    ...(room.nextCourse ? { nextCourse: room.nextCourse } : {}),
  };
}

type TimedMeeting = { start: number; end: number; course?: string };

function timedMeetings(meetings: readonly { starts: string; ends: string; course?: string }[]): TimedMeeting[] {
  const timed: TimedMeeting[] = [];
  for (const meeting of meetings) {
    const start = minutesFrom(meeting.starts, "1970-01-01");
    const end = minutesFrom(meeting.ends, "1970-01-01");
    if (start == null || end == null || end <= start) continue;
    const course = meeting.course?.trim();
    timed.push(course ? { start, end, course } : { start, end });
  }
  return timed;
}

/**
 * Course names for the status line. A back-to-back block is named for the
 * meeting that ends it, not the one running at `at`. The next course is the
 * one that starts at the free-until time; a blank meeting in between doesn't
 * lend its later class's name.
 */
export function classroomCourses(
  meetings: readonly { starts: string; ends: string; course?: string }[],
  at: number,
): { currentCourse?: string; nextCourse?: string } {
  const timed = timedMeetings(meetings);
  const merged = mergeBookings(timed.map(({ start, end }) => ({ start, end })));
  const covering = merged.find((booking) => booking.start <= at && booking.end > at);
  const upcoming = merged.find((booking) => booking.start > at && booking.start < 1440);
  let currentCourse: string | undefined;
  if (covering) {
    let last: TimedMeeting | undefined;
    for (const meeting of timed) {
      if (meeting.start >= covering.end || meeting.end <= covering.start) continue;
      if (!last || meeting.end > last.end || (meeting.end === last.end && meeting.start >= last.start)) last = meeting;
    }
    currentCourse = last?.course;
  }
  const nextCourse = upcoming ? timed.find((meeting) => meeting.start === upcoming.start && meeting.course)?.course : undefined;
  return {
    ...(currentCourse ? { currentCourse } : {}),
    ...(nextCourse ? { nextCourse } : {}),
  };
}

function meetingBookings(meetings: ClassroomRoomInput["meetings"]): SlotBooking[] {
  const bookings: SlotBooking[] = [];
  for (const meeting of meetings) {
    const start = minutesFrom(meeting.starts, "1970-01-01");
    const end = minutesFrom(meeting.ends, "1970-01-01");
    if (start == null || end == null || end <= start) continue;
    bookings.push({ start, end });
  }
  return bookings;
}

function libcalBookings(intervals: { start: string; end: string }[], date: string): SlotBooking[] {
  const bookings: SlotBooking[] = [];
  for (const interval of intervals) {
    const start = minutesFrom(interval.start, date);
    const end = minutesFrom(interval.end, date);
    if (start == null || end == null || end <= start) continue;
    bookings.push({ start, end });
  }
  return bookings;
}

/**
 * Eight half-hour slots from `from` (rounded down) plus a status line.
 * A booking that only straddles the boundary marks both slots. A booking that
 * ends exactly when a slot starts does not mark that slot.
 */
export function buildRoomSlots(input: {
  from: Date;
  bookable: readonly BookableRoomInput[];
  availability: AvailabilityResult;
  classrooms: readonly ClassroomRoomInput[];
}): RoomSlot[] {
  const parts = detroitParts(input.from);
  const start = slotWindowStart(input.from);
  const bookedByItem = new Map<number, { start: string; end: string }[]>();
  if (!isUnavailable(input.availability)) {
    for (const item of input.availability.items) bookedByItem.set(item.libcalItemId, item.booked);
  }
  const unavailable = isUnavailable(input.availability);

  const rooms: RoomSlot[] = [];
  const bookableByRoom = new Map<string, RoomSlot & { bookings: SlotBooking[] }>();

  for (const room of input.bookable) {
    const id = `libcal:${room.instance}:${room.libcalItemId}`;
    if (unavailable) {
      const slot: RoomSlot = {
        id,
        name: room.name,
        roomNumber: room.roomNumber,
        floor: room.floor,
        capacity: room.capacity,
        kind: "bookable",
        bookingUrl: room.bookingUrl,
        ...(room.spaceId ? { spaceId: room.spaceId } : {}),
        slots: null,
        status: "Availability unavailable",
      };
      rooms.push(slot);
      if (room.roomNumber) bookableByRoom.set(room.roomNumber, { ...slot, bookings: [] });
      continue;
    }
    const bookings = mergeBookings(libcalBookings(bookedByItem.get(room.libcalItemId) ?? [], parts.date));
    const slot: RoomSlot & { bookings: SlotBooking[] } = {
      id,
      name: room.name,
      roomNumber: room.roomNumber,
      floor: room.floor,
      capacity: room.capacity,
      kind: "bookable",
      bookingUrl: room.bookingUrl,
      ...(room.spaceId ? { spaceId: room.spaceId } : {}),
      bookings,
      slots: slotsFor(bookings, start),
      status: statusAt(bookings, parts.minutes),
    };
    rooms.push(slot);
    if (room.roomNumber) bookableByRoom.set(room.roomNumber, slot);
  }

  for (const room of input.classrooms) {
    const bookings = meetingBookings(room.meetings);
    const existing = bookableByRoom.get(room.roomNumber);
    if (existing) {
      if (existing.slots == null) continue;
      const merged = mergeBookings([...existing.bookings, ...bookings]);
      existing.bookings = merged;
      existing.slots = slotsFor(merged, start);
      existing.status = statusAt(merged, parts.minutes);
      if (existing.floor == null) existing.floor = room.floor;
      if (existing.capacity == null) existing.capacity = room.capacity;
      continue;
    }
    rooms.push({
      id: `class:${room.roomCode}`,
      name: `Room ${room.roomNumber}`,
      roomNumber: room.roomNumber,
      floor: room.floor,
      capacity: room.capacity,
      kind: "classroom",
      slots: slotsFor(bookings, start),
      status: statusAt(bookings, parts.minutes),
      ...classroomCourses(room.meetings, parts.minutes),
    });
  }

  return rooms
    .map((room) => presentRoom(room))
    .sort(
      (a, b) =>
        (a.floor ?? 999) - (b.floor ?? 999) ||
        (a.roomNumber ?? "").localeCompare(b.roomNumber ?? "", undefined, { numeric: true }) ||
        a.name.localeCompare(b.name),
    );
}

export type RoomSlotsState = {
  rooms: RoomSlot[];
  loaded: boolean;
  error: string | null;
  /** Instant these rooms were built for. Stays on the previous window during a refetch. */
  asOf: Date | null;
};

type BookableRecord = {
  instance: string;
  libcal_item_id: number;
  title: string;
  room_number: string | null;
  floor: number | null;
  capacity: number | null;
  booking_url: string;
  space_id: string | null;
};

type MeetingRecord = {
  room_code: string;
  room_number: string;
  starts: string;
  ends: string;
  course: string;
  weekdays: number[];
  first_day: string;
  last_day: string;
};

type ClassroomRecord = {
  room_code: string;
  room_number: string | null;
  floor_label: string | null;
  seats: number | null;
};

export function useRoomSlots(buildingSlug: string | null, from: Date): RoomSlotsState {
  const fromMinute = Math.floor(from.getTime() / 60_000);
  const requestKey = `${buildingSlug ?? ""}\n${fromMinute}`;
  const [state, setState] = useState<{ key: string; rooms: RoomSlot[]; loaded: boolean; error: string | null }>(() => ({
    key: "",
    rooms: [],
    loaded: false,
    error: null,
  }));

  useEffect(() => {
    if (!getSupabaseEnv() || !buildingSlug) return;
    const supabase = createClient();
    const windowFrom = new Date(fromMinute * 60_000);
    let cancelled = false;

    (async () => {
      try {
        const [bookable, availabilityResponse, classroomRows, meetings, classroomDetails] = await Promise.all([
          readAll<BookableRecord>((start, end) =>
            supabase
              .from("bookable_items")
              .select("instance, libcal_item_id, title, room_number, floor, capacity, booking_url, space_id")
              .eq("building_slug", buildingSlug)
              .eq("is_listed", true)
              .eq("kind", "space")
              .order("libcal_item_id")
              .range(start, end),
          ),
          fetch(`/api/rooms/availability?buildingSlug=${encodeURIComponent(buildingSlug)}`)
            .then(async (response) => (response.ok ? parseAvailabilityResult(await response.json()) : { status: "unavailable" as const }))
            .catch(() => ({ status: "unavailable" as const })),
          supabase.rpc("classroom_availability", { as_of: windowFrom.toISOString() }),
          readAll<MeetingRecord>((start, end) =>
            supabase
              .from("classroom_meetings")
              .select("room_code, room_number, starts, ends, course, weekdays, first_day, last_day")
              .eq("building_slug", buildingSlug)
              .order("room_code")
              .range(start, end),
          ),
          readAll<ClassroomRecord>((start, end) =>
            supabase
              .from("classrooms")
              .select("room_code, room_number, floor_label, seats")
              .eq("building_slug", buildingSlug)
              .order("room_code")
              .range(start, end),
          ),
        ]);
        if (classroomRows.error) throw classroomRows.error;

        const date = detroitParts(windowFrom).date;
        const weekday = detroitParts(windowFrom).weekday;
        // classroom_meetings uses the Registrar's codes ("AH-2163") and
        // classrooms uses MClassrooms' ("AH2163"), so join on the room number
        // within the building instead of the code.
        const details = new Map(classroomDetails.map((row) => [roomKey(row.room_number), row]));
        const meetingsByRoom = new Map<string, MeetingRecord[]>();
        for (const meeting of meetings) {
          if (date < meeting.first_day || date > meeting.last_day) continue;
          if (!meeting.weekdays.includes(weekday)) continue;
          const list = meetingsByRoom.get(meeting.room_code) ?? [];
          list.push(meeting);
          meetingsByRoom.set(meeting.room_code, list);
        }

        const classrooms: ClassroomRoomInput[] = [];
        const seen = new Set<string>();
        for (const row of classroomRows.data ?? []) {
          if (row.building_slug !== buildingSlug || !row.room_number || seen.has(row.room_code)) continue;
          seen.add(row.room_code);
          const detail = details.get(roomKey(row.room_number));
          const roomMeetings = meetingsByRoom.get(row.room_code) ?? [];
          classrooms.push({
            roomCode: row.room_code,
            roomNumber: row.room_number,
            floor: floorFromLabel(detail?.floor_label ?? null) ?? floorFromRoomNumber(row.room_number),
            capacity: detail?.seats ?? null,
            meetings: roomMeetings.map((meeting) => ({
              starts: meeting.starts,
              ends: meeting.ends,
              course: meeting.course,
            })),
          });
        }

        const rooms = buildRoomSlots({
          from: windowFrom,
          bookable: bookable.map((room) => ({
            instance: room.instance,
            libcalItemId: room.libcal_item_id,
            name: room.title,
            roomNumber: room.room_number,
            floor: room.floor,
            capacity: room.capacity,
            bookingUrl: room.booking_url,
            spaceId: room.space_id,
          })),
          availability: availabilityResponse,
          classrooms,
        });
        if (!cancelled) setState({ key: requestKey, rooms, loaded: true, error: null });
      } catch (error) {
        console.error("Room slots failed to load", error);
        if (!cancelled) setState({ key: requestKey, rooms: [], loaded: true, error: "Rooms failed to load." });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [buildingSlug, fromMinute, requestKey]);

  const staleMinute =
    buildingSlug && state.key.startsWith(`${buildingSlug}\n`) ? Number(state.key.slice(buildingSlug.length + 1)) : null;
  const shownMinute = !buildingSlug ? null : state.key === requestKey ? fromMinute : staleMinute;
  const asOfMs = shownMinute == null ? null : shownMinute * 60_000;
  const asOf = useMemo(() => (asOfMs == null || !Number.isFinite(asOfMs) ? null : new Date(asOfMs)), [asOfMs]);

  if (!getSupabaseEnv()) return { rooms: [], loaded: true, error: "Supabase isn't configured.", asOf: null };
  if (!buildingSlug) return { rooms: [], loaded: true, error: null, asOf: null };
  // The start minute rolls over every half hour. Keep showing the same
  // building's rooms while that refetch runs instead of flashing a skeleton.
  if (state.key !== requestKey) {
    const sameBuilding = state.key.startsWith(`${buildingSlug}\n`);
    if (sameBuilding) return { rooms: state.rooms, loaded: true, error: state.error, asOf };
    return { rooms: [], loaded: false, error: null, asOf: null };
  }
  return { rooms: state.rooms, loaded: state.loaded, error: state.error, asOf };
}
