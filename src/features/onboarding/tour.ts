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

// Pages the tour never opens over by itself: admin tools, and the sign-in
// steps, which redirect away almost at once. It waits for a normal page.
const BLOCKED_PATHS = ["/admin", "/admins-only", "/login", "/auth"] as const;

export function isTourBlockedPath(pathname: string): boolean {
  return BLOCKED_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/** How long since the last tap or key press before the tour may appear. */
export const TOUR_IDLE_MS = 1500;

/**
 * Whether the tour should open by itself: null for no, 0 for now, or how
 * many milliseconds to wait before asking again. Once per visit at most:
 * closing it marks the account done, and `alreadyOpened` covers the moment
 * between the close and that save landing. If someone is in the middle of
 * tapping or typing (a slow account row), it waits until they pause instead
 * of appearing under their finger.
 */
export function autoOpenDelay(input: {
  onboardingDue: boolean;
  alreadyOpened: boolean;
  open: boolean;
  pathname: string;
  /** Null when nothing has been tapped or typed since the page loaded. */
  msSinceInteraction: number | null;
}): number | null {
  if (!input.onboardingDue || input.alreadyOpened || input.open) return null;
  if (isTourBlockedPath(input.pathname)) return null;
  if (input.msSinceInteraction == null || input.msSinceInteraction >= TOUR_IDLE_MS) return 0;
  return TOUR_IDLE_MS - input.msSinceInteraction;
}

/**
 * What to save when the tour closes: "done" only for a pending tour. No
 * value already counts as done (an existing account, or a guest), and
 * saving one would upload this device's whole settings document for it.
 */
export function onboardingAfterClose(current: "pending" | "done" | null): "done" | null {
  return current === "pending" ? "done" : null;
}

/**
 * The note shown after the tour closes. Leaving early (Skip for now, Esc,
 * the close button) says where to find it again. Finishing says nothing
 * extra: the Done screen already said it.
 */
export function closeNote(step: TourStep): string | null {
  return step === "done" ? null : "You can open the welcome tour again from Preferences.";
}
