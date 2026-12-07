import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SETTINGS, DEFAULT_STUDY, parseSettings, settingsDocument, type Settings } from "./model.ts";
import { planAccountLoad } from "./onboarding.ts";

function device(patch: Partial<Settings> = {}, extras: Record<string, unknown> = {}) {
  return { settings: { ...DEFAULT_SETTINGS, study: { ...DEFAULT_STUDY }, ...patch }, extras };
}

test("first sign-in: an account with no row opens the tour and saves it as pending", () => {
  for (const remote of [null, undefined, {}]) {
    const plan = planAccountLoad(remote, device(), false);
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
  const plan = planAccountLoad({}, guest, false);
  assert.equal(plan.showOnboarding, true);
  assert.equal(plan.settings.theme, "dark");
  assert.equal(plan.settings.contrast, "more");
  assert.equal(plan.settings.text, 150);
  assert.deepEqual(plan.settings.study, guest.settings.study);
  assert.deepEqual(plan.extras, { palette: "cvd" });
});

test("first sign-in ignores a tour another account finished on this device", () => {
  const plan = planAccountLoad(null, device({ onboarding: "done" }), false);
  assert.equal(plan.showOnboarding, true);
  assert.equal(plan.settings.onboarding, "pending");
});

test("existing user: saved settings without a tour value count as onboarded", () => {
  const remote = { theme: "light", study: { noise: "low_noise" } };
  const plan = planAccountLoad(remote, device({ theme: "dark" }), false);
  assert.equal(plan.showOnboarding, false);
  assert.equal(plan.saveToAccount, false);
  assert.equal(plan.settings.theme, "light");
  assert.equal(plan.settings.study.noise, "low_noise");
  // Nothing is invented for them: the next save still leaves it out.
  assert.equal(plan.settings.onboarding, null);
  assert.equal("onboarding" in settingsDocument(plan.settings, plan.extras), false);
});

test("a finished or skipped tour does not open again", () => {
  const plan = planAccountLoad({ theme: "dark", onboarding: "done" }, device(), false);
  assert.equal(plan.showOnboarding, false);
  assert.equal(plan.settings.onboarding, "done");
});

test("a tour left halfway opens again, with the answers saved so far", () => {
  const remote = { onboarding: "pending", study: { noise: "quiet", brightness: "dim" } };
  const plan = planAccountLoad(remote, device(), false);
  assert.equal(plan.showOnboarding, true);
  assert.equal(plan.settings.study.noise, "quiet");
  assert.equal(plan.settings.study.brightness, "dim");
});

test("a change made before the account loaded wins, but the tour state stays the account's", () => {
  const local = device({ theme: "dark", onboarding: "pending" });
  const finished = planAccountLoad({ theme: "light", onboarding: "done" }, local, true);
  assert.equal(finished.settings.theme, "dark");
  assert.equal(finished.settings.onboarding, "done");
  assert.equal(finished.saveToAccount, true);
  assert.equal(finished.showOnboarding, false);

  const legacy = planAccountLoad({ theme: "light" }, local, true);
  assert.equal(legacy.settings.onboarding, null);
  assert.equal(legacy.showOnboarding, false);
});

test("delete account and sign up again: the row is gone, so the tour shows again", () => {
  // The delete cascades user_settings, so the next sign-in reads no row.
  const before = planAccountLoad({ theme: "dark", onboarding: "done" }, device(), false);
  assert.equal(before.showOnboarding, false);
  const after = planAccountLoad(null, device(before.settings), false);
  assert.equal(after.showOnboarding, true);
});

test("the saved document round-trips the tour state", () => {
  for (const onboarding of ["pending", "done"] as const) {
    const plan = parseSettings(settingsDocument({ ...DEFAULT_SETTINGS, onboarding }, {}));
    assert.equal(plan.settings.onboarding, onboarding);
    assert.equal("onboarding" in plan.extras, false);
  }
});
