import { ARRIVAL_KEY } from "@/features/check-in/arrival";
import { BOOKINGS_STORAGE_KEY } from "@/features/check-in/booking-memory";
import { DENIED_KEY, DISMISS_KEY, VISIT_KEY } from "@/features/check-in/location-prompt-state";
import { DOCK_WIDTH_STORAGE_KEY } from "@/features/map/dock-width";
import { PRE_PROMPT_STORAGE_KEY } from "@/lib/location";
import { SETTINGS_STORAGE_KEY, THEME_STORAGE_KEY } from "@/lib/settings/model";

// What Soothe Spaces keeps in this browser, cleared after "Delete account" so
// signing in again starts like a new visitor. Auth itself lives in cookies,
// which the server clears (src/features/account/actions.ts).

/** Every localStorage key the app writes today. */
export const LOCAL_STORAGE_KEYS = [
  SETTINGS_STORAGE_KEY, // display settings and study preferences (copied to a new account on sign-in)
  THEME_STORAGE_KEY, // next-themes' copy of the theme
  DOCK_WIDTH_STORAGE_KEY, // width of the map's side dock
  BOOKINGS_STORAGE_KEY, // rooms the user tapped Book on, for the check-in prompt
  ARRIVAL_KEY, // buildings the arrival check-in prompt already fired for today
  DISMISS_KEY, // location prompt "Not now"
  DENIED_KEY, // location permission denied
  PRE_PROMPT_STORAGE_KEY, // location pre-prompt acknowledged
] as const;

/** Every sessionStorage key the app writes today. */
export const SESSION_STORAGE_KEYS = [
  VISIT_KEY, // location prompt already shown this visit
] as const;

/**
 * Prefixes the app's keys use. Any key that starts with one is cleared too,
 * so a key added later (for example by onboarding) needs no change here.
 * `sb-` is Supabase's; today its auth session is in cookies, not storage.
 */
export const APP_KEY_PREFIXES = ["soothe-", "soothespaces:", "sb-"] as const;

export type KeyedStorage = Pick<Storage, "length" | "key" | "removeItem">;

export function isAppKey(key: string, known: readonly string[] = []): boolean {
  return known.includes(key) || APP_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/** The keys to remove: every known key, plus any present key with an app prefix. */
export function appKeysToClear(present: readonly string[], known: readonly string[]): string[] {
  const keys = new Set<string>(known);
  for (const key of present) {
    if (isAppKey(key, known)) keys.add(key);
  }
  return [...keys];
}

function presentKeys(storage: KeyedStorage): string[] {
  const keys: string[] = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (key !== null) keys.push(key);
  }
  return keys;
}

/** Removes the app's keys from one storage area. Returns the keys it removed. */
export function clearAppStorage(storage: KeyedStorage | undefined, known: readonly string[]): string[] {
  if (!storage) return [];
  let present: string[] = [];
  try {
    present = presentKeys(storage);
  } catch {
    // Storage can throw when blocked; still try the known keys.
  }
  const removed: string[] = [];
  for (const key of appKeysToClear(present, known)) {
    try {
      storage.removeItem(key);
      if (present.includes(key)) removed.push(key);
    } catch {
      // Keep going: one failed key shouldn't leave the rest behind.
    }
  }
  return removed;
}

function storageArea(get: () => Storage): Storage | undefined {
  try {
    return get();
  } catch {
    // Reading window.localStorage throws when site data is blocked.
    return undefined;
  }
}

/** Clears everything the app keeps in this browser's local and session storage. */
export function clearClientState(): void {
  if (typeof window === "undefined") return;
  clearAppStorage(storageArea(() => window.localStorage), LOCAL_STORAGE_KEYS);
  clearAppStorage(storageArea(() => window.sessionStorage), SESSION_STORAGE_KEYS);
}
