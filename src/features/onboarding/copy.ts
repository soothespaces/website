import type {
  Settings,
  StudyBrightness,
  StudyDaylight,
  StudyNiceToHave,
  StudyNoise,
  StudyPreferences,
  StudySetting,
  StudyWhen,
} from "@/lib/settings/model";
import {
  BRIGHTNESS_OPTIONS,
  DAYLIGHT_OPTIONS,
  NICE_TO_HAVE_OPTIONS,
  NOISE_OPTIONS,
  SETTING_OPTIONS,
  WHEN_OPTIONS,
} from "@/features/side-view/preferences/study-groups";

// Words for the welcome tour. Values and names come from the Preferences
// screen's lists (study-groups.ts), so a choice made here looks the same
// there. Each option adds one short sentence that says what it is like to
// be in that space. "Any" is always offered and always reads "Doesn't matter".
//
// Plain words, short sentences, no exclamation marks. Never ask why.

export type TourOption<T extends string> = { value: T; label: string; hint: string };

export const ANY_LABEL = "Doesn't matter";

function withHints<T extends string>(
  options: readonly { value: T; label: string }[],
  hints: Record<T, string>,
): TourOption<T>[] {
  return options.map((option) => ({
    value: option.value,
    label: option.value === "any" ? ANY_LABEL : option.label,
    hint: hints[option.value],
  }));
}

const NOT_SURE = "Or you're not sure yet.";

export const TOUR_NOISE: TourOption<StudyNoise>[] = withHints(NOISE_OPTIONS, {
  quiet: "Silent study. Whispers at most.",
  low_noise: "Soft background sound. Quiet conversations.",
  conversational: "People talk at a normal volume.",
  any: NOT_SURE,
});

/** Bars for each noise choice, the same scale as the noise badge on a space. */
export const TOUR_NOISE_BARS: Record<StudyNoise, number> = Object.fromEntries(
  NOISE_OPTIONS.map((option) => [option.value, option.bars]),
) as Record<StudyNoise, number>;

export const TOUR_BRIGHTNESS: TourOption<StudyBrightness>[] = withHints(BRIGHTNESS_OPTIONS, {
  dim: "Soft, low light. Few bright lamps.",
  moderate: "Ordinary indoor light.",
  bright: "Lots of light, like a bright classroom.",
  any: NOT_SURE,
});

export const TOUR_DAYLIGHT: TourOption<StudyDaylight>[] = withHints(DAYLIGHT_OPTIONS, {
  lots: "Big windows and natural light.",
  any: NOT_SURE,
});

export const TOUR_SETTING: TourOption<StudySetting>[] = withHints(SETTING_OPTIONS, {
  open: "One big shared room with lots of tables.",
  enclosed: "A smaller space with walls around you.",
  any: NOT_SURE,
});

// Getting in and getting around come first: they decide whether a space
// works at all.
export const ACCESS_VALUES = ["accessible", "restroom", "entrance"] as const satisfies readonly StudyNiceToHave[];
export const WORK_VALUES = [
  "outlets",
  "monitors_or_computers",
  "printer",
  "whiteboard",
] as const satisfies readonly StudyNiceToHave[];

const NICE_TO_HAVE_HINTS: Record<StudyNiceToHave, string> = {
  accessible: "Step-free. No stairs to get in.",
  restroom: "An all-gender restroom on the same floor.",
  entrance: "A short way from the door.",
  outlets: "To charge a laptop or phone.",
  monitors_or_computers: "A screen to plug into, or a computer to use.",
  printer: "A printer in the same building.",
  whiteboard: "Somewhere to write and sketch.",
};

const NICE_TO_HAVE = withHints(NICE_TO_HAVE_OPTIONS, NICE_TO_HAVE_HINTS);

function pick(values: readonly StudyNiceToHave[]): TourOption<StudyNiceToHave>[] {
  return values.map((value) => NICE_TO_HAVE.find((option) => option.value === value)!);
}

export const TOUR_ACCESS = pick(ACCESS_VALUES);
export const TOUR_WORK = pick(WORK_VALUES);

export const TOUR_WHEN: TourOption<StudyWhen>[] = withHints(WHEN_OPTIONS, {
  mornings: "Before noon.",
  afternoons: "Noon to about 5.",
  evenings: "About 5 to 9.",
  late_night: "After 9.",
});

export const TOUR_COPY = {
  welcome: {
    title: "Welcome to Soothe Spaces",
    lead: "Find a study space on campus by how it feels: how loud, how bright, how busy, and how easy it is to get in.",
    plan: "Next: 4 short questions, about a minute. You can skip any of them.",
    privacy:
      "Your answers only change the order of suggestions. They never hide a space. They're private to your account and never shown to anyone. Change them anytime in Preferences.",
    // Someone replaying the tour without an account.
    privacyDevice:
      "Your answers only change the order of suggestions. They never hide a space. They're saved on this device and never shown to anyone. Change them anytime in Preferences.",
    start: "Get started",
    later: "Skip for now",
  },
  comfort: {
    title: "Make the screen comfortable",
    lead: "Changes show right away. Pick what's easiest on your eyes.",
  },
  sound: {
    title: "What sound level helps you focus?",
    lead: "Think of a place where you got work done.",
  },
  space: {
    title: "What light and room feel best?",
    lead: "Pick one in each group, or leave it as Doesn't matter.",
  },
  nearby: {
    title: "What do you need nearby?",
    lead: "Pick any that apply. Leave them all off if nothing matters.",
  },
  done: {
    title: "You're all set",
    lead: "Here's what you picked. It only changes the order of suggestions. Nothing is hidden.",
    saved: "Saved to your account. You can change this anytime in Preferences.",
    savedDevice: "Saved on this device. You can change this anytime in Preferences.",
    location:
      "Location is optional. If you want walking times, turn it on from the map when you're ready. We won't ask now.",
    find: "Find me a spot now",
    explore: "Explore the map",
  },
} as const;

// The Done screen's summary, one plain line per topic.

function labelOf<T extends string>(options: readonly TourOption<T>[], value: T): string {
  return options.find((option) => option.value === value)?.label ?? ANY_LABEL;
}

function listOf<T extends string>(options: readonly TourOption<T>[], values: readonly T[]): string {
  if (values.length === 0) return "Nothing picked";
  return options
    .filter((option) => values.includes(option.value))
    .map((option) => option.label)
    .join(", ");
}

export type SummaryRow = { term: string; detail: string };

const TEXT_NAMES: Record<Settings["text"], string | null> = {
  100: null,
  112.5: "large text",
  125: "larger text",
  150: "largest text",
};

/** "Dark, high contrast, largest text" or "Same as device". */
export function displaySummary(settings: Pick<Settings, "theme" | "contrast" | "text" | "motion">): string {
  const parts = [
    settings.theme === "light" ? "Light" : settings.theme === "dark" ? "Dark" : null,
    settings.contrast === "more" ? "high contrast" : settings.contrast === "normal" ? "standard contrast" : null,
    TEXT_NAMES[settings.text],
    settings.motion === "reduce" ? "reduced motion" : null,
  ].filter((part): part is string => part != null);
  if (parts.length === 0) return "Same as device";
  const sentence = parts.join(", ");
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

export function studySummary(study: StudyPreferences): SummaryRow[] {
  return [
    { term: "Sound", detail: labelOf(TOUR_NOISE, study.noise) },
    { term: "Light", detail: labelOf(TOUR_BRIGHTNESS, study.brightness) },
    { term: "Daylight", detail: study.daylight === "lots" ? "Lots" : ANY_LABEL },
    { term: "Room", detail: labelOf(TOUR_SETTING, study.setting) },
    { term: "Nearby", detail: listOf([...TOUR_ACCESS, ...TOUR_WORK], study.niceToHave) },
    { term: "When", detail: study.when.length === 0 ? "Any time" : listOf(TOUR_WHEN, study.when) },
  ];
}
