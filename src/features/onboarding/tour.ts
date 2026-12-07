// The welcome tour's steps and the rules for moving between them. Pure, so
// the flow is tested without a browser (onboarding.test.ts).

export const TOUR_STEPS = ["welcome", "comfort", "sound", "space", "nearby", "done"] as const;
export type TourStep = (typeof TOUR_STEPS)[number];

// The four numbered steps. Welcome and Done are not counted, so the promise
// on the welcome screen ("4 short questions") matches "Step 1 of 4".
export const QUESTION_STEPS = ["comfort", "sound", "space", "nearby"] as const satisfies readonly TourStep[];

/** Why the tour opened. */
export type TourOrigin =
  /** The account's first sign-in, or a tour left unfinished. */
  | "first-sign-in"
  /** "Show the welcome tour again" in Preferences. */
  | "replay"
  /** `?onboarding=1` in development only, for testing without Google sign-in. */
  | "preview";

export type TourState = { open: false } | { open: true; step: TourStep; origin: TourOrigin };

export type TourAction =
  | { type: "start"; origin: TourOrigin }
  | { type: "next" }
  | { type: "back" }
  | { type: "close" };

export const CLOSED_TOUR: TourState = { open: false };

export function tourReducer(state: TourState, action: TourAction): TourState {
  if (action.type === "start") {
    // Always from the top: the welcome screen says what's coming.
    return { open: true, step: "welcome", origin: action.origin };
  }
  if (!state.open) return state;
  if (action.type === "close") return CLOSED_TOUR;
  const index = TOUR_STEPS.indexOf(state.step);
  if (action.type === "next") {
    const step = TOUR_STEPS[Math.min(index + 1, TOUR_STEPS.length - 1)];
    return { ...state, step };
  }
  const step = TOUR_STEPS[Math.max(index - 1, 0)];
  return { ...state, step };
}

/** 1 to 4 for a question step, null for Welcome and Done. */
export function questionNumber(step: TourStep): number | null {
  const index = (QUESTION_STEPS as readonly TourStep[]).indexOf(step);
  return index === -1 ? null : index + 1;
}

/** "Step 2 of 4", or null on Welcome and Done. */
export function stepLabel(step: TourStep): string | null {
  const number = questionNumber(step);
  return number == null ? null : `Step ${number} of ${QUESTION_STEPS.length}`;
}

/**
 * Whether the tour should open by itself. Once per visit at most: closing it
 * marks the account done, and `alreadyOpened` covers the moment between the
 * close and that save landing.
 */
export function shouldAutoOpen(input: { onboardingDue: boolean; alreadyOpened: boolean; open: boolean }): boolean {
  return input.onboardingDue && !input.alreadyOpened && !input.open;
}

/**
 * The note shown after the tour closes. Leaving early (Skip for now, Esc,
 * the close button) says where to find it again. Finishing says nothing
 * extra: the Done screen already said it.
 */
export function closeNote(step: TourStep): string | null {
  return step === "done" ? null : "You can open the welcome tour again from Preferences.";
}
