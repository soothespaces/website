import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SETTINGS, DEFAULT_STUDY, parseSettings, settingsDocument, type Settings } from "./model.ts";
import { planAccountLoad, recordChanges } from "./onboarding.ts";

function device(patch: Partial<Settings> = {}, extras: Record<string, unknown> = {}) {
  return { settings: { ...DEFAULT_SETTINGS, study: { ...DEFAULT_STUDY }, ...patch }, extras };
}

test("first sign-in: an account with no row opens the tour and saves it as pending", () => {
  for (const remote of [null, undefined, {}]) {
    const plan = planAccountLoad(remote, device(), null);
    assert.equal(plan.showOnboarding, true, String(remote));
    assert.equal(plan.saveToAccount, true);
    assert.equal(plan.settings.onboarding, "pending");
    assert.equal(settingsDocument(plan.settings, plan.extras).onboarding, "pending");
  }
});

test("guest prefill: choices made before signing up carry into the account and the tour", () => {
  const guest = device(
    {
      theme: "dark",
      contrast: "more",
      text: 150,
      study: { ...DEFAULT_STUDY, noise: "quiet", niceToHave: ["accessible", "restroom"], when: ["evenings"] },
    },
    { palette: "cvd" },
  );
  const plan = planAccountLoad({}, guest, null);
  assert.equal(plan.showOnboarding, true);
  assert.equal(plan.settings.theme, "dark");
  assert.equal(plan.settings.contrast, "more");
  assert.equal(plan.settings.text, 150);
  assert.deepEqual(plan.settings.study, guest.settings.study);
  assert.deepEqual(plan.extras, { palette: "cvd" });
});

test("first sign-in ignores a tour another account finished on this device", () => {
  const plan = planAccountLoad(null, device({ onboarding: "done" }), null);
  assert.equal(plan.showOnboarding, true);
  assert.equal(plan.settings.onboarding, "pending");
});

test("existing user: saved settings without a tour value count as onboarded", () => {
  const remote = { theme: "light", study: { noise: "low_noise" } };
  const plan = planAccountLoad(remote, device({ theme: "dark" }), null);
  assert.equal(plan.showOnboarding, false);
  assert.equal(plan.saveToAccount, false);
  assert.equal(plan.settings.theme, "light");
  assert.equal(plan.settings.study.noise, "low_noise");
  // Nothing is invented for them: the next save still leaves it out.
  assert.equal(plan.settings.onboarding, null);
  assert.equal("onboarding" in settingsDocument(plan.settings, plan.extras), false);
});

test("a finished or skipped tour does not open again", () => {
  const plan = planAccountLoad({ theme: "dark", onboarding: "done" }, device(), null);
  assert.equal(plan.showOnboarding, false);
  assert.equal(plan.settings.onboarding, "done");
});

test("a tour left halfway opens again, with the answers saved so far", () => {
  const remote = { onboarding: "pending", study: { noise: "quiet", brightness: "dim" } };
  const plan = planAccountLoad(remote, device(), null);
  assert.equal(plan.showOnboarding, true);
  assert.equal(plan.settings.study.noise, "quiet");
  assert.equal(plan.settings.study.brightness, "dim");
});

test("a change made before the account loaded wins, but the tour state stays the account's", () => {
  const local = device({ theme: "dark", onboarding: "pending" });
  const changes = recordChanges(null, device().settings, { theme: "dark" });
  const finished = planAccountLoad({ theme: "light", onboarding: "done" }, local, changes);
  assert.equal(finished.settings.theme, "dark");
  assert.equal(finished.settings.onboarding, "done");
  assert.equal(finished.saveToAccount, true);
  assert.equal(finished.showOnboarding, false);

  const legacy = planAccountLoad({ theme: "light" }, local, changes);
  assert.equal(legacy.settings.onboarding, null);
  assert.equal(legacy.showOnboarding, false);
});

// Review B1 / item 1: an existing account (no tour value) with a slow row.
// This device has other values. Closing a replayed tour, or a change made
// while the row loads, must not put the device's values over the account's.
const ACCOUNT = {
  theme: "dark",
  text: 150,
  study: { noise: "quiet", niceToHave: ["accessible"], when: ["evenings"] },
};
const OTHER_DEVICE = device({
  theme: "light",
  text: 100,
  study: { ...DEFAULT_STUDY, noise: "conversational", niceToHave: ["printer"] },
});

test("existing account, slow row: a tour state written on the device is not uploaded", () => {
  // The provider records the tour close as a change; recordChanges drops it.
  const changes = recordChanges(null, OTHER_DEVICE.settings, { onboarding: "done" });
  assert.deepEqual(changes, { settings: {}, study: {} });
  const plan = planAccountLoad(ACCOUNT, device({ ...OTHER_DEVICE.settings, onboarding: "done" }), changes);
  assert.equal(plan.saveToAccount, false);
  assert.equal(plan.settings.text, 150);
  assert.equal(plan.settings.study.noise, "quiet");
  assert.deepEqual(plan.settings.study.niceToHave, ["accessible"]);
  assert.equal(plan.settings.onboarding, null);
  assert.equal(plan.showOnboarding, false);
});

test("existing account, slow row: only the fields changed are laid over the account", () => {
  let changes = recordChanges(null, OTHER_DEVICE.settings, { contrast: "more" });
  // The real editors hand over the whole study block.
  changes = recordChanges(changes, OTHER_DEVICE.settings, { study: { ...OTHER_DEVICE.settings.study, brightness: "dim" } });
  assert.deepEqual(changes.study, { brightness: "dim" });
  const plan = planAccountLoad(ACCOUNT, OTHER_DEVICE, changes);
  assert.equal(plan.saveToAccount, true);
  assert.equal(plan.settings.contrast, "more");
  assert.equal(plan.settings.study.brightness, "dim");
  // Everything not touched is still the account's.
  assert.equal(plan.settings.theme, "dark");
  assert.equal(plan.settings.text, 150);
  assert.equal(plan.settings.study.noise, "quiet");
  assert.deepEqual(plan.settings.study.niceToHave, ["accessible"]);
  assert.deepEqual(plan.settings.study.when, ["evenings"]);
});

test("a device's leftover tour state never decides an account's", () => {
  // Leftover "done" from another account: a new account still gets the tour.
  assert.equal(planAccountLoad(null, device({ onboarding: "done" }), recordChanges(null, device().settings, { onboarding: "done" })).showOnboarding, true);
  // Leftover "pending": an existing account is not sent through it.
  const existing = planAccountLoad(ACCOUNT, device({ onboarding: "pending" }), recordChanges(null, device().settings, { theme: "light" }));
  assert.equal(existing.showOnboarding, false);
  assert.equal(existing.settings.onboarding, null);
});

test("delete account and sign up again: the row is gone, so the tour shows again", () => {
  // The delete cascades user_settings, so the next sign-in reads no row.
  const before = planAccountLoad({ theme: "dark", onboarding: "done" }, device(), null);
  assert.equal(before.showOnboarding, false);
  const after = planAccountLoad(null, device(before.settings), null);
  assert.equal(after.showOnboarding, true);
});

test("the saved document round-trips the tour state", () => {
  for (const onboarding of ["pending", "done"] as const) {
    const plan = parseSettings(settingsDocument({ ...DEFAULT_SETTINGS, onboarding }, {}));
    assert.equal(plan.settings.onboarding, onboarding);
    assert.equal("onboarding" in plan.extras, false);
  }
});
