import { parseSettings, type Settings, type StudyPreferences } from "./model";
import { planAccountLoad, recordChanges, type AccountLoadPlan, type VisitChanges } from "./onboarding";

// How the settings on this device and a signed-in account's row stay in step.
// Pure, so every path the provider takes is tested here (sync.test.ts); the
// provider only does the reading, writing and rendering.
//
// - Until a signed-in user's row has been read, a change stays on this
//   device and is remembered as pending, tagged with who made it.
// - When the row arrives, only the pending fields are laid over it (see
//   planAccountLoad). Pending changes made under a different signed-in user
//   are dropped, never laid over this account.
// - After that, a change is uploaded straight away and not recorded.
// - Pending changes are kept in localStorage, so a failed read doesn't lose
//   them: the next successful read applies them.

export const PENDING_STORAGE_KEY = "soothe-settings-pending";

export type PendingChanges = {
  /** The signed-in user they were made under, or null (a guest, or the session still loading). */
  userId: string | null;
  changes: VisitChanges;
};

export type SyncState = {
  settings: Settings;
  extras: Record<string, unknown>;
  /** The user whose row has been read and merged in this tab. */
  loadedFor: string | null;
  pending: PendingChanges | null;
};

export function initialSync(
  stored: { settings: Settings; extras: Record<string, unknown> },
  pending: PendingChanges | null = null,
): SyncState {
  return { settings: stored.settings, extras: stored.extras, loadedFor: null, pending };
}

/** Whether pending changes made under `from` may be laid over `to`'s account. */
function belongsTo(from: string | null, to: string | null): boolean {
  return from === null || to === null || from === to;
}

/**
 * Who made a change: a signed-in user's id, null while the session is still
 * loading, or GUEST once it's known nobody is signed in.
 */
export const GUEST = "guest" as const;
export type Actor = string | null | typeof GUEST;

/**
 * A change made on this device. `upload` says to save the new settings to
 * the signed-in user's account now. A guest's changes are only this
 * device's: they reach an account as the device copy on a first sign-in,
 * never laid over an existing account's row.
 */
export function localChange(
  state: SyncState,
  actor: Actor,
  patch: Partial<Settings>,
): { state: SyncState; upload: boolean } {
  const settings = { ...state.settings, ...patch };
  if (actor === GUEST) return { state: { ...state, settings }, upload: false };
  const userId = actor;
  if (userId !== null && state.loadedFor === userId) {
    return { state: { ...state, settings }, upload: true };
  }
  const carried = state.pending && belongsTo(state.pending.userId, userId) ? state.pending : null;
  const changes = recordChanges(carried?.changes ?? null, state.settings, patch);
  const tag = userId ?? carried?.userId ?? null;
  return { state: { ...state, settings, pending: { userId: tag, changes } }, upload: false };
}

/** A study change: merged against the current study block, then recorded field by field. */
export function studyChange(
  state: SyncState,
  actor: Actor,
  patch: Partial<StudyPreferences>,
): { state: SyncState; upload: boolean } {
  return localChange(state, actor, { study: { ...state.settings.study, ...patch } });
}

/** The session's user changed (sign-in, sign-out, or another account in another tab). */
export function sessionChanged(state: SyncState, userId: string | null): SyncState {
  if (state.loadedFor === null || state.loadedFor === userId) return state;
  // The new user's row must be read before anything is uploaded for them.
  return { ...state, loadedFor: null };
}

/** Another tab saved settings on this device. */
export function storageChanged(
  state: SyncState,
  stored: { settings: Settings; extras: Record<string, unknown> },
): SyncState {
  return { ...state, settings: stored.settings, extras: stored.extras };
}

/** `userId`'s account row has been read. */
export function accountLoaded(
  state: SyncState,
  userId: string,
  remote: unknown,
): { state: SyncState; plan: AccountLoadPlan } {
  const pending = state.pending && belongsTo(state.pending.userId, userId) ? state.pending.changes : null;
  const plan = planAccountLoad(remote, { settings: state.settings, extras: state.extras }, pending);
  return {
    state: { settings: plan.settings, extras: plan.extras, loadedFor: userId, pending: null },
    plan,
  };
}

type Reader = Pick<Storage, "getItem"> | undefined;
type Writer = Pick<Storage, "setItem" | "removeItem"> | undefined;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Pending changes saved on this device, with anything unknown dropped. */
export function readPending(storage: Reader): PendingChanges | null {
  try {
    const raw = storage?.getItem(PENDING_STORAGE_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!isRecord(value) || !isRecord(value.changes)) return null;
    const userId = typeof value.userId === "string" ? value.userId : null;
    const rawSettings = isRecord(value.changes.settings) ? value.changes.settings : {};
    const rawStudy = isRecord(value.changes.study) ? value.changes.study : {};
    // Run the values through the settings parser so only valid ones survive.
    const parsed = parseSettings({ ...rawSettings, study: rawStudy }).settings;
    const settings: Record<string, unknown> = {};
    for (const key of ["theme", "contrast", "text", "motion", "defaultView"] as const) {
      if (key in rawSettings && rawSettings[key] === parsed[key]) settings[key] = parsed[key];
    }
    const study: Record<string, unknown> = {};
    for (const key of Object.keys(parsed.study) as (keyof StudyPreferences)[]) {
      if (!(key in rawStudy)) continue;
      const kept = parsed.study[key];
      if (JSON.stringify(kept) === JSON.stringify(rawStudy[key])) study[key] = kept;
    }
    if (Object.keys(settings).length === 0 && Object.keys(study).length === 0) return null;
    return { userId, changes: { settings, study } };
  } catch {
    return null;
  }
}

export function writePending(storage: Writer, pending: PendingChanges | null): void {
  try {
    if (pending) storage?.setItem(PENDING_STORAGE_KEY, JSON.stringify(pending));
    else storage?.removeItem(PENDING_STORAGE_KEY);
  } catch {
    // Private browsing or a full quota. The changes still apply this visit.
  }
}
