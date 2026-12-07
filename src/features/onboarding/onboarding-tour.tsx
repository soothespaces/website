"use client";

import { usePathname, useRouter } from "next/navigation";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useEffect, useId, useRef } from "react";
import { overlayClassName } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CloseIcon, TargetIcon } from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { cancelFindSpotRequest, requestFindSpot } from "@/features/find-spot/request";
import { useSettings } from "@/lib/settings/settings-provider";
import { cx } from "@/lib/cx";
import { ROUTES } from "@/lib/site";
import { TOUR_COPY } from "./copy";
import { ComfortStep, DoneStep, NearbyStep, SoundStep, SpaceStep, WelcomeMark, WelcomeStep } from "./steps";
import {
  QUESTION_STEPS,
  autoOpenDelay,
  closeNote,
  onboardingAfterClose,
  questionNumber,
  stepLabel,
  type TourStep,
} from "./tour";
import { closeTour, dispatchTour, openTour, useTour } from "./tour-store";

const TITLES: Record<TourStep, string> = {
  welcome: TOUR_COPY.welcome.title,
  comfort: TOUR_COPY.comfort.title,
  sound: TOUR_COPY.sound.title,
  space: TOUR_COPY.space.title,
  nearby: TOUR_COPY.nearby.title,
  done: TOUR_COPY.done.title,
};

const LEADS: Partial<Record<TourStep, string>> = {
  comfort: TOUR_COPY.comfort.lead,
  sound: TOUR_COPY.sound.lead,
  space: TOUR_COPY.space.lead,
  nearby: TOUR_COPY.nearby.lead,
};

/** `?onboarding=1` opens the tour, in development only (Google sign-in can't run in a headless browser). */
const PREVIEW_PARAM = "onboarding";

// The welcome tour, mounted once in the root layout. It opens by itself
// after an account's first sign-in (see planAccountLoad), and again from
// Preferences. Full screen on a phone, a centered window on wider screens.
//
// Calm on purpose: no timers, no auto-advance, no swiping, no sound. The only
// motion is the shared overlay fade, which reduced motion turns off. The
// buttons sit in the same places on every step.
export function OnboardingTour() {
  const { onboardingDue, settings, update } = useSettings();
  const tour = useTour();
  const toast = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const opened = useRef(false);
  const lastInteraction = useRef<number | null>(null);

  useEffect(() => {
    const note = () => {
      lastInteraction.current = Date.now();
    };
    window.addEventListener("pointerdown", note, true);
    window.addEventListener("keydown", note, true);
    return () => {
      window.removeEventListener("pointerdown", note, true);
      window.removeEventListener("keydown", note, true);
    };
  }, []);

  // Opens on a normal page, once nobody is mid-tap or mid-typing.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = () => {
      const delay = autoOpenDelay({
        onboardingDue,
        alreadyOpened: opened.current,
        open: tour.open,
        pathname,
        msSinceInteraction: lastInteraction.current == null ? null : Date.now() - lastInteraction.current,
      });
      if (delay == null) return;
      if (delay > 0) {
        timer = setTimeout(check, delay);
        return;
      }
      opened.current = true;
      openTour("first-sign-in");
    };
    check();
    return () => clearTimeout(timer);
  }, [onboardingDue, tour.open, pathname]);

  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    if (new URLSearchParams(window.location.search).get(PREVIEW_PARAM) === "1") openTour("preview");
  }, []);

  // A "Find me a spot now" still waiting when someone leaves the map is
  // dropped, so it can't open a space later out of nowhere.
  useEffect(() => {
    if (pathname !== ROUTES.map) cancelFindSpotRequest();
  }, [pathname]);

  if (!tour.open) return null;
  const step = tour.step;

  // Closing at any point counts as done, so it never opens by itself again.
  // Only a pending tour is saved as done: no value already counts as done,
  // and writing one for an existing account would upload this device's
  // whole settings document over the account's.
  function close() {
    // Counts as this visit's showing, so a row that arrives later (or a
    // leftover "pending" on this device) can't open it again right away.
    opened.current = true;
    closeTour();
    const onboarding = onboardingAfterClose(settings.onboarding);
    if (onboarding) update({ onboarding });
    const note = closeNote(step);
    if (note) toast({ title: "Welcome tour closed", description: note, announce: "status" });
  }

  function goToMap() {
    if (pathname !== ROUTES.map) router.push(ROUTES.map);
  }

  function findSpot() {
    close();
    // On the map, Home is brought back (search cleared, panel closed) and
    // its "Find me a spot now" takes this request.
    requestFindSpot();
    goToMap();
  }

  function explore() {
    close();
    goToMap();
  }

  return (
    <DialogPrimitive.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className={overlayClassName} />
        <TourFrame step={step} onClose={close} onFindSpot={findSpot} onExplore={explore} />
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

function TourFrame({
  step,
  onClose,
  onFindSpot,
  onExplore,
}: {
  step: TourStep;
  onClose: () => void;
  onFindSpot: () => void;
  onExplore: () => void;
}) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const number = questionNumber(step);
  const label = stepLabel(step);
  const lead = LEADS[step];

  // Each step starts at its top, with focus on its heading, so a screen
  // reader hears the new question and a keyboard starts from there.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
    headingRef.current?.focus();
  }, [step]);

  const next = () => dispatchTour({ type: "next" });
  const back = () => dispatchTour({ type: "back" });

  return (
    <DialogPrimitive.Content
      aria-labelledby={headingId}
      aria-describedby={undefined}
      // A stray tap outside must not throw away the tour. Esc and the close
      // button still close it.
      onPointerDownOutside={(event) => event.preventDefault()}
      onInteractOutside={(event) => event.preventDefault()}
      onOpenAutoFocus={(event) => {
        event.preventDefault();
        headingRef.current?.focus();
      }}
      className={cx(
        "fixed inset-0 z-50 flex flex-col bg-background text-foreground outline-none",
        "sm:inset-auto sm:top-1/2 sm:left-1/2 sm:max-h-[calc(100dvh-4rem)] sm:w-[min(40rem,calc(100%-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-lg sm:border sm:border-border sm:shadow-lg",
        "data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out",
      )}
    >
      <header className="flex flex-col gap-2 border-b border-border px-4 pt-1 pb-3 sm:gap-3 sm:px-6 sm:pt-3 sm:pb-4">
        <div className="flex min-h-11 items-center justify-between gap-3">
          <p className="text-sm font-medium text-muted-foreground">
            {label ?? (step === "welcome" ? "About a minute" : "Done")}
          </p>
          <DialogPrimitive.Close asChild>
            <Button variant="ghost" size="icon" aria-label="Close the welcome tour" className="-mr-2">
              <CloseIcon />
            </Button>
          </DialogPrimitive.Close>
        </div>
        <Progress filled={step === "done" ? QUESTION_STEPS.length : (number ?? 0)} />
        {/* Read out when the step changes; the heading takes focus too. */}
        <p aria-live="polite" className="sr-only">
          {label ?? (step === "done" ? "All steps done." : "")}
        </p>
      </header>

      <div ref={bodyRef} className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        {step === "welcome" ? <WelcomeMark /> : null}
        <div className="flex flex-col gap-2">
          <DialogPrimitive.Title asChild>
            <h2 id={headingId} ref={headingRef} tabIndex={-1} className="text-xl sm:text-2xl">
              {TITLES[step]}
            </h2>
          </DialogPrimitive.Title>
          {lead ? <p className="text-muted-foreground">{lead}</p> : null}
        </div>
        {step === "welcome" ? <WelcomeStep /> : null}
        {step === "comfort" ? <ComfortStep /> : null}
        {step === "sound" ? <SoundStep headingId={headingId} /> : null}
        {step === "space" ? <SpaceStep /> : null}
        {step === "nearby" ? <NearbyStep /> : null}
        {step === "done" ? <DoneStep /> : null}
      </div>

      {/* Phones: Back and the quiet option on one row, the main action full
          width under them, nearest the thumb. Wider: one row, main action
          on the right. Same places on every step. */}
      <footer className="grid grid-cols-[auto_1fr] items-center gap-2 border-t border-border px-4 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:flex sm:px-6 sm:py-3">
        <div className="sm:mr-auto">
          {step === "welcome" ? null : (
            <Button variant="outline" onClick={back}>
              Back
            </Button>
          )}
        </div>
        <div className="justify-self-end">
          {step === "welcome" ? (
            <Button variant="ghost" onClick={onClose}>
              {TOUR_COPY.welcome.later}
            </Button>
          ) : step === "done" ? (
            <Button variant="ghost" onClick={onExplore}>
              {TOUR_COPY.done.explore}
            </Button>
          ) : (
            // Moves on without changing anything; the name says so.
            <Button variant="ghost" onClick={next} aria-label="Skip this question">
              Skip
            </Button>
          )}
        </div>
        <div className="col-span-2">
          {step === "welcome" ? (
            <Button className="w-full sm:w-auto" onClick={next}>
              {TOUR_COPY.welcome.start}
            </Button>
          ) : step === "done" ? (
            <Button className="w-full sm:w-auto" onClick={onFindSpot}>
              <TargetIcon />
              {TOUR_COPY.done.find}
            </Button>
          ) : (
            <Button className="w-full sm:w-auto" onClick={next}>
              Continue
            </Button>
          )}
        </div>
      </footer>
    </DialogPrimitive.Content>
  );
}

// Four flat segments, one per question. No sliding fill.
function Progress({ filled }: { filled: number }) {
  return (
    <div aria-hidden="true" className="grid grid-cols-4 gap-1.5">
      {QUESTION_STEPS.map((step, index) => (
        <span
          key={step}
          className={cx("h-2 rounded-full border", index < filled ? "border-primary bg-primary" : "border-input")}
        />
      ))}
    </div>
  );
}
