import {
  isEmptySettings,
  parseSettings,
  type Settings,
  type StudyPreferences,
} from "./model";

// What happens to settings when a signed-in account's row has been read, and
// whether the welcome tour opens. Pure, so the rules are tested without
// Supabase (onboarding.test.ts). The provider applies the result.

export type StoredSettings = { settings: Settings; extras: Record<string, unknown> };

/**
 * What was changed in this visit before the account's row arrived. Only
 * these fields are laid over the account's copy, so a change made while the
 * row loads can't replace the rest of someone's saved preferences.
 */
export type VisitChanges = {
  settings: Partial<Omit<Settings, "study" | "onboarding">>;
  study: Partial<StudyPreferences>;
};

/**
 * Adds a change to the visit's list. The tour state is never recorded: it
 * belongs to the account, and a device must not decide it.
 */
export function recordChanges(
  previous: VisitChanges | null,
  patch: Partial<Settings>,
  /** The fields a study change actually touched, when known. */
  studyPatch?: Partial<StudyPreferences>,
): VisitChanges {
  const settings: Partial<Settings> = { ...previous?.settings, ...patch };
  delete settings.study;
  delete settings.onboarding;
  return {
    settings,
    study: { ...previous?.study, ...(studyPatch ?? patch.study ?? {}) },
  };
}

export type AccountLoadPlan = StoredSettings & {
  /** Save `settings` to the account. False when the account copy is used as is. */
  saveToAccount: boolean;
  /** Open the welcome tour. */
  showOnboarding: boolean;
};

export function planAccountLoad(
  remote: unknown,
  device: StoredSettings,
  /** Changes made in this visit before the row arrived, or null. */
  changes: VisitChanges | null,
): AccountLoadPlan {
  // First sign-in: the account has nothing yet. It starts from this
  // device's choices, so anything set as a guest prefills the tour, and the
  // tour is marked pending so a reload before it ends brings it back.
  // Whatever this device remembers from another account's tour is ignored.
  if (isEmptySettings(remote)) {
    return {
      settings: { ...device.settings, onboarding: "pending" },
      extras: device.extras,
      saveToAccount: true,
      showOnboarding: true,
    };
  }

  const account = parseSettings(remote);
  // Only an account that started the tour and never finished or closed it
  // sees it again. No value means the account was saved before the tour
  // existed: an existing user, who is not sent through it.
  const showOnboarding = account.settings.onboarding === "pending";

  const changed =
    changes != null && (Object.keys(changes.settings).length > 0 || Object.keys(changes.study).length > 0);
  if (!changed) return { ...account, saveToAccount: false, showOnboarding };

  // This visit's changes win, field by field. Everything else, and the tour
  // state, stays as the account had it.
  return {
    settings: {
      ...account.settings,
      ...changes.settings,
      study: { ...account.settings.study, ...changes.study },
      onboarding: account.settings.onboarding,
    },
    extras: account.extras,
    saveToAccount: true,
    showOnboarding,
  };
}
