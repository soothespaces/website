import assert from "node:assert/strict";
import test from "node:test";
import {
  STUDY_BRIGHTNESS_VALUES,
  STUDY_DAYLIGHT_VALUES,
  STUDY_NICE_TO_HAVE_VALUES,
  STUDY_NOISE_VALUES,
  STUDY_SETTING_VALUES,
  STUDY_WHEN_VALUES,
  DEFAULT_STUDY,
} from "../../lib/settings/model.ts";
import { NICE_TO_HAVE_OPTIONS, NOISE_OPTIONS } from "../side-view/preferences/study-groups.ts";
import {
  ANY_LABEL,
  TOUR_ACCESS,
  TOUR_BRIGHTNESS,
  TOUR_DAYLIGHT,
  TOUR_NOISE,
  TOUR_SETTING,
  TOUR_WHEN,
  TOUR_WORK,
  displaySummary,
  studySummary,
} from "./copy.ts";
import {
  CLOSED_TOUR,
  TOUR_STEPS,
  TOUR_IDLE_MS,
  autoOpenDelay,
  closeNote,
  isTourBlockedPath,
  onboardingAfterClose,
  stepLabel,
  tourReducer,
  type TourState,
} from "./tour.ts";
import {
  FIND_SPOT_ON_MAP_TTL_MS,
  FIND_SPOT_REQUEST_TTL_MS,
  armFindSpotRequest,
  cancelFindSpotRequest,
  requestFindSpot,
  watchFindSpotRequests,
  whenFindSpotRequested,
} from "../find-spot/request.ts";

function walk(state: TourState, ...types: ("next" | "back" | "close")[]): TourState {
  return types.reduce((current, type) => tourReducer(current, { type }), state);
}

const DUE = { onboardingDue: true, alreadyOpened: false, open: false, pathname: "/", msSinceInteraction: null };

test("first sign-in opens the tour once per visit", () => {
  assert.equal(autoOpenDelay(DUE), 0);
  // Closed, and the "done" save hasn't landed yet: stays closed.
  assert.equal(autoOpenDelay({ ...DUE, alreadyOpened: true }), null);
  assert.equal(autoOpenDelay({ ...DUE, open: true }), null);
  // Existing users and guests are never due.
  assert.equal(autoOpenDelay({ ...DUE, onboardingDue: false }), null);
});

test("the tour waits for a normal page", () => {
  for (const pathname of ["/admin", "/admin/spaces/x", "/admins-only", "/login", "/auth/callback"]) {
    assert.equal(isTourBlockedPath(pathname), true, pathname);
    assert.equal(autoOpenDelay({ ...DUE, pathname }), null, pathname);
  }
  for (const pathname of ["/", "/map", "/settings", "/help", "/administration-hours"]) {
    assert.equal(isTourBlockedPath(pathname), false, pathname);
  }
  assert.equal(autoOpenDelay({ ...DUE, pathname: "/map" }), 0);
});

test("the tour doesn't appear mid-tap: it waits for a short pause", () => {
  assert.equal(autoOpenDelay({ ...DUE, msSinceInteraction: 200 }), TOUR_IDLE_MS - 200);
  assert.equal(autoOpenDelay({ ...DUE, msSinceInteraction: TOUR_IDLE_MS }), 0);
  assert.equal(autoOpenDelay({ ...DUE, msSinceInteraction: 60_000 }), 0);
});

test("closing saves done only for a pending tour", () => {
  assert.equal(onboardingAfterClose("pending"), "done");
  // Existing accounts (no value), guests, and replays of a finished tour
  // save nothing, so closing never uploads this device's settings.
  assert.equal(onboardingAfterClose(null), null);
  assert.equal(onboardingAfterClose("done"), null);
});

test("the tour starts at Welcome and steps through four numbered questions", () => {
  const opened = tourReducer(CLOSED_TOUR, { type: "start", origin: "first-sign-in" });
  assert.deepEqual(opened, { open: true, step: "welcome", origin: "first-sign-in" });
  assert.equal(stepLabel("welcome"), null);

  const labels: (string | null)[] = [];
  let state = opened;
  for (let i = 1; i < TOUR_STEPS.length; i += 1) {
    state = walk(state, "next");
    labels.push(state.open ? stepLabel(state.step) : "closed");
  }
  assert.deepEqual(labels, ["Step 1 of 4", "Step 2 of 4", "Step 3 of 4", "Step 4 of 4", null]);
  assert.equal(state.open && state.step, "done");

  // Next on Done stays on Done; nothing advances by itself.
  assert.equal(walk(state, "next").open && (walk(state, "next") as { step: string }).step, "done");
  // Back on Welcome stays on Welcome.
  assert.equal((walk(opened, "back") as { step: string }).step, "welcome");
  // Back from Sound returns to the comfort step.
  assert.equal((walk(opened, "next", "next", "back") as { step: string }).step, "comfort");
});

test("skip: closing early from any step says where to find the tour again", () => {
  const opened = tourReducer(CLOSED_TOUR, { type: "start", origin: "first-sign-in" });
  for (const steps of [0, 1, 2, 3, 4]) {
    let state = opened;
    for (let i = 0; i < steps; i += 1) state = walk(state, "next");
    assert.ok(state.open);
    assert.match(closeNote(state.step) ?? "", /Preferences/);
    assert.deepEqual(walk(state, "close"), CLOSED_TOUR);
  }
  // Finishing doesn't need the note: the Done screen already said it.
  assert.equal(closeNote("done"), null);
});

test("replay: Preferences reopens a finished tour from the top", () => {
  const midway = walk(tourReducer(CLOSED_TOUR, { type: "start", origin: "first-sign-in" }), "next", "next");
  const replay = tourReducer(walk(midway, "close"), { type: "start", origin: "replay" });
  assert.deepEqual(replay, { open: true, step: "welcome", origin: "replay" });
  // Starting again while open also goes back to the top.
  assert.deepEqual(tourReducer(midway, { type: "start", origin: "replay" }), replay);
  // A closed tour ignores step moves.
  assert.equal(tourReducer(CLOSED_TOUR, { type: "next" }), CLOSED_TOUR);
});

test("every stored value has a tour answer with a plain description", () => {
  const groups = [
    [STUDY_NOISE_VALUES, TOUR_NOISE],
    [STUDY_BRIGHTNESS_VALUES, TOUR_BRIGHTNESS],
    [STUDY_DAYLIGHT_VALUES, TOUR_DAYLIGHT],
    [STUDY_SETTING_VALUES, TOUR_SETTING],
    [STUDY_NICE_TO_HAVE_VALUES, [...TOUR_ACCESS, ...TOUR_WORK]],
    [STUDY_WHEN_VALUES, TOUR_WHEN],
  ] as const;
  for (const [values, options] of groups) {
    assert.deepEqual(
      [...options.map((option) => option.value)].sort(),
      [...values].sort(),
    );
    for (const option of options) {
      assert.ok(option.hint.length > 0, option.value);
      assert.doesNotMatch(`${option.label} ${option.hint}`, /!/);
    }
  }
  // Single-choice questions always offer "Doesn't matter".
  for (const options of [TOUR_NOISE, TOUR_BRIGHTNESS, TOUR_DAYLIGHT, TOUR_SETTING]) {
    assert.equal(options.at(-1)?.label, ANY_LABEL);
  }
  // Access comes first in "What you need nearby".
  assert.deepEqual(
    TOUR_ACCESS.map((option) => option.value),
    ["accessible", "restroom", "entrance"],
  );
});

test("tour answers use the Preferences screen's names", () => {
  for (const option of TOUR_NOISE) {
    if (option.value === "any") continue;
    assert.equal(option.label, NOISE_OPTIONS.find((item) => item.value === option.value)?.label);
  }
  for (const option of [...TOUR_ACCESS, ...TOUR_WORK]) {
    assert.equal(option.label, NICE_TO_HAVE_OPTIONS.find((item) => item.value === option.value)?.label);
  }
});

test("the Done summary is plain words", () => {
  assert.equal(displaySummary({ theme: "system", contrast: "system", text: 100, motion: "system" }), "Same as device");
  assert.equal(
    displaySummary({ theme: "dark", contrast: "more", text: 150, motion: "reduce" }),
    "Dark, high contrast, largest text, reduced motion",
  );
  assert.equal(displaySummary({ theme: "system", contrast: "more", text: 100, motion: "system" }), "High contrast");

  assert.deepEqual(studySummary(DEFAULT_STUDY), [
    { term: "Sound", detail: "Doesn't matter" },
    { term: "Light", detail: "Doesn't matter" },
    { term: "Daylight", detail: "Doesn't matter" },
    { term: "Room", detail: "Doesn't matter" },
    { term: "Nearby", detail: "Nothing picked" },
    { term: "When", detail: "Any time" },
  ]);
  const picked = studySummary({
    ...DEFAULT_STUDY,
    noise: "quiet",
    setting: "enclosed",
    niceToHave: ["outlets", "accessible"],
    when: ["late_night"],
  });
  assert.equal(picked[0].detail, "Quiet");
  assert.equal(picked[3].detail, "Enclosed");
  assert.equal(picked[4].detail, "Accessible, Outlets");
  assert.equal(picked[5].detail, "Late night");
});

test("Find me a spot now from the tour reaches Home's button once", async () => {
  let runs = 0;
  requestFindSpot();
  const stop = whenFindSpotRequested(() => {
    runs += 1;
  });
  // Delivered on the next task, never inside the subscriber's effect.
  assert.equal(runs, 0);
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(runs, 1);
  // A second subscriber doesn't run the same request again.
  const other = whenFindSpotRequested(() => {
    runs += 1;
  });
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(runs, 1);
  // A request while Home is on screen runs straight away.
  requestFindSpot();
  assert.equal(runs, 2);
  stop();
  other();
});

test("a Find me a spot request lapses instead of firing much later", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  let runs = 0;
  let watched = 0;
  const stopWatch = watchFindSpotRequests(() => {
    watched += 1;
  });
  // The map is open but Home's button isn't on screen (a typed search):
  // watchers hear about it so they can bring Home back.
  requestFindSpot();
  assert.equal(watched, 1);
  // Home's button only appears after the request has lapsed.
  t.mock.timers.tick(FIND_SPOT_REQUEST_TTL_MS + 1);
  const late = whenFindSpotRequested(() => {
    runs += 1;
  });
  t.mock.timers.tick(1);
  assert.equal(runs, 0);
  late();

  // Leaving the map cancels it too.
  requestFindSpot();
  cancelFindSpotRequest();
  const after = whenFindSpotRequested(() => {
    runs += 1;
  });
  t.mock.timers.tick(1);
  assert.equal(runs, 0);
  after();

  // In time, it runs.
  requestFindSpot();
  t.mock.timers.tick(FIND_SPOT_REQUEST_TTL_MS - 100);
  const inTime = whenFindSpotRequested(() => {
    runs += 1;
  });
  t.mock.timers.tick(1);
  assert.equal(runs, 1);
  inTime();
  stopWatch();
});

test("on the map, a request gets its own clock and says so if it runs out", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"] });
  let expired = 0;
  let runs = 0;
  // A slow cold load: the map opens 45 s after the tap, still in time.
  requestFindSpot();
  t.mock.timers.tick(45_000);
  const disarm = armFindSpotRequest(() => {
    expired += 1;
  });
  // Home's button never gets on screen in time.
  t.mock.timers.tick(FIND_SPOT_ON_MAP_TTL_MS + 2);
  assert.equal(expired, 1);
  const late = whenFindSpotRequested(() => {
    runs += 1;
  });
  t.mock.timers.tick(1);
  assert.equal(runs, 0);
  late();
  disarm();

  // Taken in time: no note.
  requestFindSpot();
  const disarm2 = armFindSpotRequest(() => {
    expired += 1;
  });
  const taker = whenFindSpotRequested(() => {
    runs += 1;
  });
  t.mock.timers.tick(1);
  assert.equal(runs, 1);
  t.mock.timers.tick(FIND_SPOT_ON_MAP_TTL_MS + 2);
  assert.equal(expired, 1);
  taker();
  disarm2();
});
