import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SETTINGS, DEFAULT_STUDY, type Settings, type StudyPreferences } from "./model.ts";
import {
  GUEST,
  PENDING_STORAGE_KEY,
  accountLoaded,
  initialSync,
  localChange,
  readPending,
  sessionChanged,
  storageChanged,
  studyChange,
  writePending,
  type Actor,
  type SyncState,
} from "./sync.ts";

// These drive the same functions SettingsProvider calls: update() is
// localChange, updateStudy() is studyChange, a read row is accountLoaded,
// and a session switch (auth-js SIGNED_IN from another tab) is sessionChanged.

const A = "user-a";
const B = "user-b";

const ACCOUNT_A = {
  theme: "dark",
  text: 150,
  study: { noise: "quiet", niceToHave: ["accessible"], when: ["evenings"] },
};

function deviceState(study: Partial<StudyPreferences> = {}, settings: Partial<Settings> = {}): SyncState {
  return initialSync({
    settings: { ...DEFAULT_SETTINGS, ...settings, study: { ...DEFAULT_STUDY, ...study } },
    extras: {},
  });
}

function change(state: SyncState, actor: Actor, patch: Partial<Settings>) {
  return localChange(state, actor, patch);
}

test("B1: editors that pass the whole study block record only what changed", () => {
  let state = deviceState({ noise: "conversational", niceToHave: ["printer"] }, { theme: "light", text: 100 });

  // PreferencesScreen.save(): updateStudy({ ...study, brightness: "dim" }).
  let result = studyChange(state, A, { ...state.settings.study, brightness: "dim" });
  assert.equal(result.upload, false);
  state = result.state;
  // PreferencesForm onChange: { ...value, field } with an array rebuilt by content.
  result = studyChange(state, A, { ...state.settings.study, niceToHave: ["printer"] });
  state = result.state;
  assert.deepEqual(state.pending?.changes.study, { brightness: "dim" });

  const { plan } = accountLoaded(state, A, ACCOUNT_A);
  assert.equal(plan.saveToAccount, true);
  assert.equal(plan.settings.study.brightness, "dim");
  // The account's own study answers survive.
  assert.equal(plan.settings.study.noise, "quiet");
  assert.deepEqual(plan.settings.study.niceToHave, ["accessible"]);
  assert.deepEqual(plan.settings.study.when, ["evenings"]);
  assert.equal(plan.settings.text, 150);
  assert.equal(plan.settings.theme, "dark");
});

test("B1: Reset in Settings records only the fields it actually changed", () => {
  let state = deviceState({ noise: "quiet" });
  // StudyPreferencesSection Reset: updateStudy({ ...DEFAULT_STUDY, niceToHave: [], when: [] }).
  state = studyChange(state, A, { ...DEFAULT_STUDY, niceToHave: [], when: [] }).state;
  assert.deepEqual(state.pending?.changes.study, { noise: "any" });
});

test("B1: a field changed and changed back is still sent, with its latest value", () => {
  let state = deviceState({ noise: "quiet" });
  state = studyChange(state, A, { noise: "low_noise" }).state;
  state = studyChange(state, A, { ...state.settings.study, noise: "quiet" }).state;
  assert.deepEqual(state.pending?.changes.study, { noise: "quiet" });
});

test("B2: changes made after the account loaded are uploaded, not recorded for the next account", () => {
  let state = deviceState();
  state = accountLoaded(state, A, { theme: "light", text: 125, study: { noise: "quiet" } }).state;
  let result = change(state, A, { text: 150, contrast: "more" });
  assert.equal(result.upload, true);
  state = result.state;
  result = studyChange(state, A, { noise: "conversational" });
  assert.equal(result.upload, true);
  state = result.state;
  assert.equal(state.pending, null);

  // Another tab signs in as B; this tab follows (auth-js SIGNED_IN).
  state = sessionChanged(state, B);
  assert.equal(state.loadedFor, null);
  // Nothing is uploaded for B before B's row is read.
  assert.equal(change(state, B, { motion: "reduce" }).upload, false);

  const bRow = { theme: "dark", text: 100, contrast: "normal", study: { noise: "any", brightness: "bright" }, onboarding: "done" };
  const { plan } = accountLoaded(state, B, bRow);
  assert.equal(plan.saveToAccount, false);
  assert.equal(plan.settings.text, 100);
  assert.equal(plan.settings.contrast, "normal");
  assert.equal(plan.settings.study.noise, "any");
});

test("B2: changes waiting for A's row are dropped if B's row loads instead", () => {
  let state = deviceState();
  // A changes things while A's row is still loading.
  state = change(state, A, { text: 150 }).state;
  state = studyChange(state, A, { noise: "conversational" }).state;
  assert.equal(state.pending?.userId, A);
  // The tab switches to B before A's row arrives.
  state = sessionChanged(state, B);
  const { plan } = accountLoaded(state, B, { theme: "dark", text: 100, study: { noise: "quiet" } });
  assert.equal(plan.saveToAccount, false);
  assert.equal(plan.settings.text, 100);
  assert.equal(plan.settings.study.noise, "quiet");
});

test("B2: delete account in one tab, sign up again; an old tab doesn't carry the deleted account's changes", () => {
  let state = deviceState();
  state = accountLoaded(state, A, ACCOUNT_A).state;
  state = change(state, A, { contrast: "more" }).state; // uploaded to A, not recorded
  // The other tab deletes A and clears this device's storage.
  state = storageChanged(state, { settings: { ...DEFAULT_SETTINGS, study: { ...DEFAULT_STUDY } }, extras: {} });
  // Signing up again makes a new account; this tab follows it.
  const A2 = "user-a-new";
  state = sessionChanged(state, A2);
  const { plan } = accountLoaded(state, A2, null);
  assert.equal(plan.showOnboarding, true);
  assert.equal(plan.settings.contrast, "system");
  assert.equal(plan.settings.text, 100);
});

test("changes made while the session loads apply to whoever signs in", () => {
  let state = deviceState();
  state = change(state, null, { contrast: "more" }).state;
  assert.equal(state.pending?.userId, null);
  state = change(state, A, { motion: "reduce" }).state;
  assert.equal(state.pending?.userId, A);
  const { plan } = accountLoaded(state, A, ACCOUNT_A);
  assert.equal(plan.settings.contrast, "more");
  assert.equal(plan.settings.motion, "reduce");
  assert.equal(plan.settings.text, 150);
});

test("a guest's changes stay on the device and are never laid over an existing account", () => {
  let state = deviceState();
  const result = change(state, GUEST, { text: 125 });
  assert.equal(result.upload, false);
  state = result.state;
  assert.equal(state.pending, null);
  const existing = accountLoaded(state, A, ACCOUNT_A).plan;
  assert.equal(existing.settings.text, 150);
  assert.equal(existing.saveToAccount, false);
  // A first sign-in still takes the device copy.
  const first = accountLoaded(state, A, {}).plan;
  assert.equal(first.settings.text, 125);
  assert.equal(first.showOnboarding, true);
});

test("S1: pending changes survive a failed read in localStorage, for the same user only", () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
  let state = deviceState({ niceToHave: ["printer"] });
  state = studyChange(state, A, { ...state.settings.study, brightness: "dim" }).state;
  writePending(storage, state.pending);
  assert.ok(store.has(PENDING_STORAGE_KEY));

  // Next visit: the device copy and the pending list are read back.
  const pending = readPending(storage);
  assert.deepEqual(pending, { userId: A, changes: { settings: {}, study: { brightness: "dim" } } });
  const next = initialSync({ settings: state.settings, extras: {} }, pending);
  const forA = accountLoaded(next, A, ACCOUNT_A).plan;
  assert.equal(forA.settings.study.brightness, "dim");
  assert.equal(forA.saveToAccount, true);
  assert.deepEqual(forA.settings.study.niceToHave, ["accessible"]);
  // Another user signing in on this device doesn't get them.
  const forB = accountLoaded(next, B, ACCOUNT_A).plan;
  assert.equal(forB.saveToAccount, false);
  assert.equal(forB.settings.study.brightness, "any");

  writePending(storage, null);
  assert.equal(store.has(PENDING_STORAGE_KEY), false);
});

test("readPending keeps only valid values", () => {
  const raw = JSON.stringify({
    userId: A,
    changes: { settings: { text: 999, contrast: "more", palette: "x" }, study: { noise: "loud", brightness: "dim", when: ["noon"] } },
  });
  const pending = readPending({ getItem: () => raw });
  assert.deepEqual(pending, { userId: A, changes: { settings: { contrast: "more" }, study: { brightness: "dim" } } });
  assert.equal(readPending({ getItem: () => "not json" }), null);
  assert.equal(readPending({ getItem: () => JSON.stringify({ userId: A, changes: { settings: {}, study: {} } }) }), null);
});
