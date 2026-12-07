import { isEmptySettings, parseSettings, type Settings } from "./model";

// What happens to settings when a signed-in account's row has been read, and
// whether the welcome tour opens. Pure, so the rules are tested without
// Supabase (onboarding.test.ts). The provider applies the result.

export type StoredSettings = { settings: Settings; extras: Record<string, unknown> };

export type AccountLoadPlan = StoredSettings & {
  /** Save `settings` to the account. False when the account copy is used as is. */
  saveToAccount: boolean;
  /** Open the welcome tour. */
  showOnboarding: boolean;
};

export function planAccountLoad(
  remote: unknown,
  device: StoredSettings,
  /** Something was changed in this visit before the account row arrived. */
  changedThisVisit: boolean,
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

  if (changedThisVisit) {
    // This visit's changes win, as before, but the tour state is the
    // account's: a device can't mark someone else's tour done or pending.
    return {
      settings: { ...device.settings, onboarding: account.settings.onboarding },
      extras: device.extras,
      saveToAccount: true,
      showOnboarding,
    };
  }

  return { ...account, saveToAccount: false, showOnboarding };
}
