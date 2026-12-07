"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorNote, useRetry } from "@/components/ui/error-note";
import { TargetIcon } from "@/components/ui/icons";
import { useMapState } from "@/features/map/map-state";
import type { HomeCatalog } from "@/features/side-view/home/use-home-catalog";
import { spaceTitle } from "@/features/spaces";
import { useLocation } from "@/lib/location/use-location";
import { useStudyPreferences } from "@/lib/settings/settings-provider";
import { findSpotNow } from "./find";
import { loadAvailability, loadBusynessNow, loadRoomRows, waitForFix } from "./live-data";
import { whenFindSpotRequested } from "./request";
import { startFindSession } from "./session";

type State =
  | { kind: "idle" }
  | { kind: "finding" }
  | { kind: "empty" }
  | { kind: "error"; message: string; reload: boolean };

/** Long enough to read "Finding a spot…", short enough not to feel slow. */
const MIN_FINDING_MS = 450;
/** A permitted location gets this long to report a first fix. */
const FIX_WAIT_MS = 1500;
/** Home's catalog gets this long before the button gives up. */
const CATALOG_WAIT_MS = 15_000;

function delay(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

// "Find me a spot now" at the top of Home. One tap ranks every listed place
// for this person at this moment, opens the best one, and leaves the result
// card (FindSpotCard) on that space with "Try another".
export function FindSpot({ catalog }: { catalog: HomeCatalog }) {
  const { groupSize, filters, select } = useMapState();
  const { study } = useStudyPreferences();
  const { position } = useLocation();
  const retryScreen = useRetry();
  const hintId = useId();
  const [state, setState] = useState<State>({ kind: "idle" });
  const run = useRef(0);
  const catalogRef = useRef(catalog);
  const waiters = useRef<(() => void)[]>([]);

  useEffect(() => {
    catalogRef.current = catalog;
    if (!catalog.loaded) return;
    const ready = waiters.current;
    waiters.current = [];
    for (const resolve of ready) resolve();
  }, [catalog]);

  // A new tap, or leaving Home, abandons an answer still on its way.
  useEffect(() => {
    const current = run;
    return () => {
      current.current += 1;
    };
  }, []);

  const waitForCatalog = useCallback(() => {
    if (catalogRef.current.loaded) return Promise.resolve(true);
    return Promise.race([
      new Promise<boolean>((resolve) => waiters.current.push(() => resolve(true))),
      delay(CATALOG_WAIT_MS).then(() => false),
    ]);
  }, []);

  const find = useCallback(async () => {
    const id = ++run.current;
    setState({ kind: "finding" });
    const started = Date.now();
    try {
      // Location and the catalog load side by side. Neither ever prompts.
      const [fix, loaded] = await Promise.all([waitForFix(FIX_WAIT_MS), waitForCatalog()]);
      if (id !== run.current) return;
      const current = catalogRef.current;
      if (!loaded) {
        setState({ kind: "error", message: "Study spaces are still loading.", reload: false });
        return;
      }
      if (current.error) {
        setState({ kind: "error", message: "Couldn’t pick a spot: study spaces didn’t load.", reload: true });
        return;
      }
      const now = new Date();
      const result = await findSpotNow(
        {
          spaces: current.spaces,
          hoursBySlug: current.hoursBySlug,
          groupSize,
          study,
          filters,
          origin: fix,
          now,
        },
        {
          busyness: loadBusynessNow,
          roomRows: loadRoomRows,
          availability: loadAvailability,
          onError: (error) => console.error("Find a spot: optional read failed", error),
        },
      );
      const wait = MIN_FINDING_MS - (Date.now() - started);
      if (wait > 0) await delay(wait);
      if (id !== run.current) return;
      const best = result.mode === "none" ? null : result.picks[0];
      if (result.mode === "none" || !best) {
        setState({ kind: "empty" });
        return;
      }
      startFindSession(
        result.mode,
        result.picks.map((pick) => ({ slug: pick.space.slug, title: spaceTitle(pick.space), reason: pick.reason })),
      );
      setState({ kind: "idle" });
      select({ kind: "space", slug: best.space.slug });
    } catch (error) {
      console.error("Find a spot failed", error);
      if (id === run.current) setState({ kind: "error", message: "Couldn’t find a spot.", reload: false });
    }
  }, [filters, groupSize, select, study, waitForCatalog]);

  // The welcome tour's "Find me a spot now" lands here after it opens the map.
  useEffect(() => whenFindSpotRequested(() => void find()), [find]);

  const finding = state.kind === "finding";

  return (
    <section aria-label="Find me a spot" className="flex flex-col gap-1.5">
      <Button
        className="w-full"
        aria-describedby={hintId}
        aria-disabled={finding || undefined}
        onClick={() => {
          if (!finding) void find();
        }}
      >
        <TargetIcon className={finding ? "animate-pulse" : undefined} />
        {finding ? "Finding a spot…" : "Find me a spot now"}
      </Button>
      <p id={hintId} className="px-1 text-xs text-muted-foreground">
        {position
          ? "Open now, fits your needs and group, close by."
          : "Open now, fits your needs and group."}
      </p>
      {/* Announces the wait. The result is announced on the space it opens. */}
      <p role="status" className="sr-only">
        {finding ? "Finding a spot…" : state.kind === "empty" ? "No study spaces to suggest right now." : ""}
      </p>
      {state.kind === "empty" ? (
        <p className="px-1 text-sm">No study spaces to suggest right now. Browse all of them below.</p>
      ) : null}
      {state.kind === "error" ? (
        <ErrorNote
          message={state.message}
          onRetry={state.reload ? retryScreen : () => void find()}
          className="px-1"
        />
      ) : null}
    </section>
  );
}
