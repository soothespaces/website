"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { CloseIcon, TargetIcon } from "@/components/ui/icons";
import { useMapState } from "@/features/map/map-state";
import {
  currentPick,
  endFindSession,
  getFindSession,
  showNextPick,
  useFindSession,
  type FindSession,
  type FoundSpot,
} from "./session";

/** Wait before filling the live region, so it exists empty first and is announced. */
const ANNOUNCE_DELAY_MS = 150;

const HEADINGS: Record<FindSession["mode"], string> = {
  open: "Best spot right now",
  later: "Opens soonest",
  unlisted: "Suggested spot",
};

export function findSpotAnnouncement(session: FindSession, pick: FoundSpot): string {
  const lead =
    session.mode === "later"
      ? "Nothing good is open right now. Opens soonest"
      : session.mode === "unlisted"
        ? "Suggested spot"
        : "Best spot right now";
  const count = session.picks.length > 1 ? ` Suggestion ${session.index + 1} of ${session.picks.length}.` : "";
  return `${lead}: ${pick.title}. ${pick.reason}.${count}`;
}

// The "Find me a spot" result on the space it opened: why it was picked, and
// "Try another" for the runners-up. Shows only on the current pick.
export function FindSpotCard({ slug }: { slug: string }) {
  const session = useFindSession();
  const pick = currentPick(session);
  if (!session || !pick || pick.slug !== slug) return null;
  // Keyed so each pick mounts fresh: focus moves and the line is announced.
  return <Card key={`${session.id}:${session.index}`} session={session} pick={pick} />;
}

function Card({ session, pick }: { session: FindSession; pick: FoundSpot }) {
  const { select } = useMapState();
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const cardRef = useRef<HTMLElement>(null);
  const [announcement, setAnnouncement] = useState("");
  const total = session.picks.length;
  const slug = pick.slug;

  // Focus the result after the space screen has put focus on its title, then
  // fill the live region.
  useEffect(() => {
    // The title's focus may have scrolled the phone sheet past the card.
    // Back to the top, so Back and the card both show.
    const frame = requestAnimationFrame(() => {
      headingRef.current?.focus({ preventScroll: true, focusVisible: true } as FocusOptions);
      const card = cardRef.current;
      if (!card) return;
      // The card sits just under the toolbar, so the top of each panel scroller shows it.
      for (let node = card.parentElement; node && node !== document.body; node = node.parentElement) {
        if (node.scrollTop > 0) node.scrollTop = 0;
        if (node.hasAttribute("data-map-sheet")) break;
      }
      card.scrollIntoView({ block: "nearest" });
    });
    const timer = setTimeout(() => setAnnouncement(findSpotAnnouncement(session, pick)), ANNOUNCE_DELAY_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [session, pick]);

  // Leaving this space for anything but another pick ends the suggestion, so
  // the card doesn't reappear on a later visit. Checked a tick later so a
  // remount (Try another, React's dev double-mount) doesn't count as leaving.
  useEffect(() => {
    return () => {
      setTimeout(() => {
        if (document.querySelector(`[data-find-spot-card="${CSS.escape(slug)}"]`)) return;
        if (currentPick(getFindSession())?.slug === slug) endFindSession();
      }, 0);
    };
  }, [slug]);

  const tryAnother = () => {
    const next = showNextPick();
    if (next) select({ kind: "space", slug: next.slug }, { replace: true });
  };

  const hide = () => {
    // Focus goes to the space's own title once the card is gone.
    const scope = cardRef.current?.parentElement;
    endFindSession();
    requestAnimationFrame(() => scope?.querySelector<HTMLElement>("h2")?.focus());
  };

  return (
    <section
      ref={cardRef}
      aria-labelledby={headingId}
      data-find-spot-card={slug}
      className="relative flex flex-col gap-2 rounded-lg border border-input bg-muted/40 px-3 py-2.5"
    >
      <div className="flex items-start gap-2 pr-8">
        <TargetIcon className="mt-0.5 text-primary" />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2 id={headingId} ref={headingRef} tabIndex={-1} className="text-sm font-semibold break-words">
            {HEADINGS[session.mode]}
            {total > 1 ? (
              <span className="font-normal text-muted-foreground">{` · ${session.index + 1} of ${total}`}</span>
            ) : null}
          </h2>
          {session.mode === "later" ? (
            <p className="text-sm text-muted-foreground">Nothing good is open right now.</p>
          ) : null}
          {/* On a phone the space's own name is below the photo, off screen. */}
          <p className="text-base font-semibold tracking-tight break-words">{pick.title}</p>
          <p className="text-sm break-words">{pick.reason}</p>
        </div>
      </div>
      {total > 1 ? (
        <Button variant="outline" size="sm" onClick={tryAnother} className="self-start">
          Try another
        </Button>
      ) : null}
      {/* Last in tab order, after Try another; drawn in the corner. */}
      <Button
        variant="ghost"
        size="icon-sm"
        shape="circle"
        aria-label="Hide suggestion"
        onClick={hide}
        className="absolute top-1 right-1"
      >
        <CloseIcon />
      </Button>
      <p role="status" className="sr-only">
        {announcement}
      </p>
    </section>
  );
}
