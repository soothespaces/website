import { toRankableSpace, toStudyPreferences } from "./adapt";
import { scoreSpace } from "./index";
import type { CatalogSpace, GroupSize, MatchReasonKey, NoiseLevel, PreferenceInput, QuickFilterChips } from "./types";

// "Find me a spot now": one best place for this person at this moment, plus a
// few runners-up for "Try another". The preference fit is the shared ranking
// (`scoreSpace`); this adds what only matters right now: hours, typical
// busyness this hour, free LibCal rooms for a group, and the walk.
//
// Missing data never sinks a place. Unknown busyness, unread rooms and no
// location each add nothing, so a place is judged on what we do know.

/** Where the place is in its hours right now. Built from `openWindow` in opening-hours. */
export type SpotOpenState =
  | {
      kind: "open";
      /** Minutes until it closes. Null when it stays open past what we can see. */
      minutesLeft: number | null;
      /** "Open until 2 AM", "Open 24 hours". Null to build one from `minutesLeft`. */
      label: string | null;
    }
  | { kind: "closed"; minutesUntilOpen: number | null; opensAt: string | null }
  | { kind: "unknown" };

export type SpotCandidate<T extends CatalogSpace = CatalogSpace> = {
  space: T;
  open: SpotOpenState;
  /** Building's typical busyness for this hour, 0–100. Null or absent when unknown. */
  busyness?: number | null;
  /** LibCal rooms free now that fit the group. Null or absent when not read. */
  freeRooms?: number | null;
  /** Meters on foot. Null or absent without a location. */
  walkMeters?: number | null;
  /** Building key, so picks can come from more than one building. */
  buildingKey?: string | null;
};

export type FindSpotContext = {
  preferences?: PreferenceInput;
  /** Null means not chosen, which ranks as "Just me" like the Home chips. */
  groupSize?: GroupSize | null;
  chips?: QuickFilterChips;
};

/**
 * open: something is open now. later: nothing usable is open, so these open
 * soonest. unlisted: no hours are known anywhere we'd suggest. none: there
 * are no places at all.
 */
export type FindSpotMode = "open" | "later" | "unlisted" | "none";

export type SpotPick<T extends CatalogSpace = CatalogSpace> = {
  space: T;
  score: number;
  /** "Quiet, natural light, 4 min walk, open until 2 AM" */
  reason: string;
  /** True when it closes within {@link CLOSING_SOON_MINUTES}. */
  closingSoon: boolean;
};

export type FindSpotResult<T extends CatalogSpace = CatalogSpace> = {
  mode: FindSpotMode;
  picks: SpotPick<T>[];
};

export const FIND_WEIGHTS = {
  /** Open now. Every pick in "open" mode has it; it keeps scores comparable to rankSpaces. */
  OPEN: 100,
  /** Closes within 30 minutes. Still listed, below places with time left. */
  CLOSING_SOON: 60,
  /** Closes within the hour. */
  CLOSING_WITHIN_HOUR: 15,
  /** Typical busyness: +12 when empty, −12 when packed, 0 when unknown. */
  BUSYNESS: 12,
  /** A group (2+) and a LibCal room that fits is free now. */
  FREE_ROOM: 30,
  /** A group and every fitting room is booked now. */
  NO_FREE_ROOM: 15,
  /** On the doorstep. Halves about every 350 m (a 4–5 minute walk). */
  WALK: 30,
} as const;

export const CLOSING_SOON_MINUTES = 30;
/** Too late to walk there and sit down. Such a place is left out while others are open. */
export const TOO_LATE_MINUTES = 15;
/** About 3 mph, the same pace as Home's walk labels. */
export const METERS_PER_WALK_MINUTE = 80;
/** No more than this many picks from one building, while others are left. */
const PER_BUILDING = 2;
const WALK_DECAY_METERS = 500;
/**
 * A small default lean when no noise level is saved. Smaller than a saved
 * preference (30), so a choice always wins.
 */
const SOLO_NOISE_LEAN: Record<NoiseLevel, number> = { quiet: 8, low_noise: 5, conversational: 0, loud: -5 };
const GROUP_NOISE_LEAN: Record<NoiseLevel, number> = { quiet: -3, low_noise: 0, conversational: 5, loud: 2 };

export function walkMinutes(meters: number | null | undefined): number | null {
  if (meters == null || !Number.isFinite(meters) || meters < 0) return null;
  return Math.max(1, Math.round(meters / METERS_PER_WALK_MINUTE));
}

function finite(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function needsRoom(groupSize: GroupSize | null | undefined): boolean {
  return groupSize === "2_3" || groupSize === "4_plus";
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${Math.max(1, Math.round(minutes))} min`;
  const hours = Math.round(minutes / 60);
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

/** Preference fit from the shared ranking, without its open-now and distance terms. */
function fitOf<T extends CatalogSpace>(space: T, context: FindSpotContext) {
  // isOpenNow undefined and no distance: scoreSpace adds neither, and this
  // module scores hours and the walk itself.
  const bare: CatalogSpace = { ...space, isOpenNow: undefined, distanceMeters: null };
  return scoreSpace(bare, {
    preferences: context.preferences ?? undefined,
    groupSize: context.groupSize ?? "just_me",
    chips: context.chips,
  });
}

const FEATURE_PHRASES: Partial<Record<MatchReasonKey, string>> = {
  natural_light: "natural light",
  soft_lighting: "soft lighting",
  bright_lighting: "bright",
  enclosed: "enclosed",
  open_area: "open room",
  outlets: "outlets",
  monitors: "monitors",
  whiteboard: "whiteboard",
  near_printer: "near a printer",
  near_restroom: "restroom nearby",
  accessible: "step-free",
  near_entrance: "near an entrance",
};

const FEATURE_ORDER: MatchReasonKey[] = [
  "natural_light",
  "soft_lighting",
  "bright_lighting",
  "enclosed",
  "open_area",
  "outlets",
  "monitors",
  "whiteboard",
  "near_printer",
  "near_restroom",
  "accessible",
  "near_entrance",
];

/** Quiet places always say so. Louder ones only when asked for, or for a group. */
function noisePhrase(
  noise: string | null | undefined,
  groupSize: GroupSize | null | undefined,
  matched: readonly MatchReasonKey[],
): string | null {
  if (noise === "quiet") return "quiet";
  if (noise === "low_noise") return "low noise";
  if (noise === "conversational" && (needsRoom(groupSize) || matched.includes("conversational"))) return "OK to talk";
  if (noise === "loud" && matched.includes("loud")) return "lively";
  return null;
}

function openPhrase(open: SpotOpenState): string | null {
  if (open.kind === "open") {
    if (finite(open.minutesLeft) && open.minutesLeft <= CLOSING_SOON_MINUTES) {
      return `closes in ${formatMinutes(open.minutesLeft)}`;
    }
    if (open.label) return lowerFirst(open.label);
    if (open.minutesLeft == null) return "open now";
    return `open ${formatMinutes(open.minutesLeft)} more`;
  }
  if (open.kind === "closed") {
    if (!open.opensAt) return null;
    // "7 AM" reads "opens at 7 AM"; "tomorrow at 7 AM" and "Mon at 8 AM" stand alone.
    return /^\d/.test(open.opensAt) ? `opens at ${open.opensAt}` : `opens ${open.opensAt}`;
  }
  return "hours not listed";
}

function roomPhrase(freeRooms: number | null | undefined, groupSize: GroupSize | null | undefined): string | null {
  if (!needsRoom(groupSize) || !finite(freeRooms)) return null;
  if (freeRooms <= 0) return "rooms booked now";
  return freeRooms === 1 ? "a room is free" : `${freeRooms} rooms free`;
}

function busyPhrase(busyness: number | null | undefined): string | null {
  if (!finite(busyness)) return null;
  if (busyness <= 25) return "usually not busy now";
  if (busyness > 75) return "usually busy now";
  return null;
}

/**
 * One plain line, at most five parts: noise, what matched, a free room,
 * busyness, the walk, then the hours. The walk and the hours always show
 * when known; the rest fill in by priority.
 */
export function spotReason<T extends CatalogSpace>(
  candidate: SpotCandidate<T>,
  matched: readonly MatchReasonKey[],
  groupSize: GroupSize | null | undefined,
  mode: FindSpotMode,
): string {
  const view = toRankableSpace(candidate.space);
  const noise = noisePhrase(view.noise, groupSize, matched);
  // Daylight is worth saying even when it wasn't asked for.
  const keys = view.daylight === "bright_daylight" && !matched.includes("natural_light") ? [...matched, "natural_light" as const] : matched;
  const features = FEATURE_ORDER.filter((key) => keys.includes(key))
    .map((key) => FEATURE_PHRASES[key])
    .filter((phrase): phrase is string => Boolean(phrase));
  const room = roomPhrase(candidate.freeRooms, groupSize);
  const busy = mode === "open" ? busyPhrase(candidate.busyness) : null;
  const minutes = walkMinutes(candidate.walkMeters);
  const walk = minutes != null ? `${minutes} min walk` : null;
  const hours = openPhrase(candidate.open);

  const fixed = [walk, hours].filter((part): part is string => Boolean(part));
  const extras: { slot: number; text: string }[] = [];
  // Priority order. `slot` is where the part sits in the sentence.
  const wanted: [number, string | null][] = [
    [0, noise],
    [0.5, room],
    [1, features[0] ?? null],
    [3, busy],
    [1.5, features[1] ?? null],
  ];
  for (const [slot, text] of wanted) {
    if (!text || extras.length >= 5 - fixed.length) continue;
    extras.push({ slot, text });
  }
  const middle = extras.sort((a, b) => a.slot - b.slot).map((part) => part.text);
  // Closed now: when it opens is the news, so it leads.
  const parts =
    mode === "later" && hours ? [hours, ...middle, ...(walk ? [walk] : [])] : [...middle, ...fixed];
  if (parts.length === 0) return "A good place to study";
  return capitalize(parts.join(", "));
}

type Scored<T extends CatalogSpace> = {
  candidate: SpotCandidate<T>;
  score: number;
  matched: MatchReasonKey[];
  closingSoon: boolean;
};

function scoreNow<T extends CatalogSpace>(candidate: SpotCandidate<T>, context: FindSpotContext): Scored<T> {
  const fit = fitOf(candidate.space, context);
  let score = fit.score;
  let closingSoon = false;

  if (candidate.open.kind === "open") {
    score += FIND_WEIGHTS.OPEN;
    const left = candidate.open.minutesLeft;
    if (finite(left) && left <= CLOSING_SOON_MINUTES) {
      score -= FIND_WEIGHTS.CLOSING_SOON;
      closingSoon = true;
    } else if (finite(left) && left <= 60) {
      score -= FIND_WEIGHTS.CLOSING_WITHIN_HOUR;
    }
  }

  // No noise chosen: lean calm for one person, conversational for a group.
  const noisePreference = toStudyPreferences(context.preferences ?? null).noise;
  if (!noisePreference?.length && !context.chips?.quiet) {
    const noise = toRankableSpace(candidate.space).noise;
    const lean = needsRoom(context.groupSize) ? GROUP_NOISE_LEAN : SOLO_NOISE_LEAN;
    if (noise) score += lean[noise];
  }

  if (finite(candidate.busyness) && candidate.busyness >= 0 && candidate.busyness <= 100) {
    score += (FIND_WEIGHTS.BUSYNESS * (50 - candidate.busyness)) / 50;
  }

  if (needsRoom(context.groupSize) && finite(candidate.freeRooms)) {
    score += candidate.freeRooms > 0 ? FIND_WEIGHTS.FREE_ROOM : -FIND_WEIGHTS.NO_FREE_ROOM;
  }

  if (finite(candidate.walkMeters) && candidate.walkMeters >= 0) {
    score += FIND_WEIGHTS.WALK * Math.exp(-candidate.walkMeters / WALK_DECAY_METERS);
  }

  return { candidate, score, matched: fit.matchedReasons, closingSoon };
}

function byScore<T extends CatalogSpace>(a: Scored<T>, b: Scored<T>): number {
  if (b.score !== a.score) return b.score - a.score;
  const walkA = finite(a.candidate.walkMeters) ? a.candidate.walkMeters : Number.POSITIVE_INFINITY;
  const walkB = finite(b.candidate.walkMeters) ? b.candidate.walkMeters : Number.POSITIVE_INFINITY;
  if (walkA !== walkB) return walkA - walkB;
  return a.candidate.space.name.localeCompare(b.candidate.space.name);
}

/** Take `limit` in order, at most {@link PER_BUILDING} per building, then fill from the rest. */
function spread<T extends CatalogSpace>(sorted: readonly Scored<T>[], limit: number): Scored<T>[] {
  const chosen: Scored<T>[] = [];
  const skipped: Scored<T>[] = [];
  const perBuilding = new Map<string, number>();
  for (const entry of sorted) {
    if (chosen.length >= limit) break;
    const key = entry.candidate.buildingKey;
    const count = key ? (perBuilding.get(key) ?? 0) : 0;
    if (key && count >= PER_BUILDING) {
      skipped.push(entry);
      continue;
    }
    if (key) perBuilding.set(key, count + 1);
    chosen.push(entry);
  }
  for (const entry of skipped) {
    if (chosen.length >= limit) break;
    chosen.push(entry);
  }
  return chosen;
}

/**
 * The best places right now, best first. Never empty while there are places:
 *
 * 1. open: places open now with at least {@link TOO_LATE_MINUTES} left.
 *    Closing within half an hour comes after every other open place and says so.
 * 2. later: nothing usable is open, so the places that open soonest,
 *    earliest first, best fit first among the same opening time.
 * 3. unlisted: no hours anywhere we could suggest, so the best fit, marked
 *    "hours not listed".
 */
export function findSpots<T extends CatalogSpace>(
  candidates: readonly SpotCandidate<T>[],
  context: FindSpotContext = {},
  options: { limit?: number } = {},
): FindSpotResult<T> {
  const limit = Math.max(1, options.limit ?? 4);
  const groupSize = context.groupSize ?? "just_me";
  const finish = (mode: FindSpotMode, entries: Scored<T>[]): FindSpotResult<T> => ({
    mode,
    picks: entries.map((entry) => ({
      space: entry.candidate.space,
      score: entry.score,
      reason: spotReason(entry.candidate, entry.matched, groupSize, mode),
      closingSoon: entry.closingSoon,
    })),
  });

  const usable = candidates.filter(
    (candidate) =>
      candidate.open.kind === "open" &&
      !(finite(candidate.open.minutesLeft) && candidate.open.minutesLeft < TOO_LATE_MINUTES),
  );
  if (usable.length > 0) {
    const sorted = usable.map((candidate) => scoreNow(candidate, { ...context, groupSize })).sort(byScore);
    // Closing within half an hour comes after every place with time left,
    // whatever its fit. It only leads when nothing else is open.
    const lasting = spread(
      sorted.filter((entry) => !entry.closingSoon),
      limit,
    );
    const closing = spread(
      sorted.filter((entry) => entry.closingSoon),
      limit - lasting.length,
    );
    return finish("open", [...lasting, ...closing]);
  }

  const later = candidates.filter(
    (candidate) => candidate.open.kind === "closed" && finite(candidate.open.minutesUntilOpen),
  );
  if (later.length > 0) {
    const minutes = (candidate: SpotCandidate<T>) =>
      candidate.open.kind === "closed" && finite(candidate.open.minutesUntilOpen)
        ? candidate.open.minutesUntilOpen
        : Number.POSITIVE_INFINITY;
    // Busyness and rooms describe now, not when it opens, so only fit and walk count.
    const scored = later.map((candidate) =>
      scoreNow({ ...candidate, busyness: null, freeRooms: null }, { ...context, groupSize }),
    );
    // "Opens soonest" means it: earliest opening first, best fit among
    // places that open at the same time.
    scored.sort((a, b) => minutes(a.candidate) - minutes(b.candidate) || byScore(a, b));
    return finish("later", spread(scored, limit));
  }

  // Open but closing within minutes, or no hours at all: still an answer.
  const rest = candidates.filter((candidate) => candidate.open.kind !== "closed");
  if (rest.length > 0) {
    const sorted = rest.map((candidate) => scoreNow(candidate, { ...context, groupSize })).sort(byScore);
    const anyOpen = rest.some((candidate) => candidate.open.kind === "open");
    return finish(anyOpen ? "open" : "unlisted", spread(sorted, limit));
  }

  // Closed with no opening in sight. Show the best fits rather than nothing.
  if (candidates.length > 0) {
    const sorted = candidates.map((candidate) => scoreNow(candidate, { ...context, groupSize })).sort(byScore);
    return finish("later", spread(sorted, limit));
  }
  return { mode: "none", picks: [] };
}
