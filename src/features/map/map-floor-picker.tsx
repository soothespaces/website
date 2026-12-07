"use client";

import { ToggleGroup } from "radix-ui";
import { useId } from "react";
import { cx } from "@/lib/cx";
import { levelLabel } from "./floor-wings";
import { useMapState } from "./map-state";
import { levelRows } from "./panel/floor-switcher";
import type { FloorPlan } from "./use-floor-index";

// The open building's floors, on the map itself: a column with the top
// floor at the top, the floor on screen filled and named in the header,
// like an elevator panel. A building drawn as wings (Hatcher) gets a
// switch for the wing above the column. The panel keeps its own switcher.
export function MapFloorPicker({
  plan,
  floors,
  pending = false,
}: {
  plan: FloorPlan;
  floors: readonly FloorPlan[];
  // The floor picked is still loading; the map keeps the last one until then.
  pending?: boolean;
}) {
  const { setLevel, route } = useMapState();
  const headingId = useId();
  const rows = levelRows([...floors]);
  const row = rows.find((item) => item.plans.some((p) => p.level === plan.level)) ?? rows[0];
  if (!row) return null;
  const wings = rows.filter((item) => item.label);
  // The phone search bar sits under the Layers button on routes other than Home.
  const home = route.kind === "home";

  return (
    <nav
      aria-labelledby={headingId}
      className={cx(
        "absolute left-2.5 z-10 flex w-[4.5rem] flex-col overflow-hidden rounded-xl bg-card text-card-foreground shadow-[0_0_0_1px_var(--input),0_4px_16px_rgb(0_0_0/0.12)] md:top-[4rem]",
        home ? "top-[4rem]" : "top-[7.5rem]",
        "max-h-[calc(100%-var(--map-sheet-peek)-8.5rem)] md:max-h-[calc(100%-5rem)]",
      )}
    >
      <div className="flex flex-col items-center gap-0.5 border-b border-border bg-primary/10 px-1 py-2 text-center">
        <span className="text-[0.6875rem] font-medium tracking-wide text-muted-foreground uppercase">Floor</span>
        <span id={headingId} className="text-sm leading-tight font-bold text-primary">
          {levelLabel(plan)}
        </span>
        <span role="status" className="sr-only">
          {pending ? `Loading ${levelLabel(plan)}` : ""}
        </span>
      </div>
      {wings.length > 1 ? (
        <ToggleGroup.Root
          type="single"
          aria-label="Wing"
          value={row.label ?? ""}
          onValueChange={(label) => {
            const next = wings.find((item) => item.label === label);
            if (!next) return;
            // The same floor in the other wing, or its lowest above ground.
            const same = next.plans.find((p) => p.floor === plan.floor);
            const fallback = next.plans.find((p) => p.floor >= 1) ?? next.plans[0];
            const target = same ?? fallback;
            if (target) setLevel(target.level);
          }}
          className="flex border-b border-border"
        >
          {wings.map((item) => (
            <ToggleGroup.Item
              key={item.label}
              value={item.label ?? ""}
              aria-label={`${item.label} wing`}
              className="flex h-9 flex-1 items-center justify-center text-xs font-semibold text-muted-foreground hover:bg-accent data-[state=on]:bg-foreground data-[state=on]:text-background"
            >
              {item.label?.charAt(0)}
            </ToggleGroup.Item>
          ))}
        </ToggleGroup.Root>
      ) : null}
      <ToggleGroup.Root
        type="single"
        aria-label={row.label ? `${row.label} floors` : "Floors"}
        orientation="vertical"
        value={plan.level}
        // Radix sends "" when the pressed item is pressed again; keep it on.
        onValueChange={(level) => level && setLevel(level)}
        className="flex min-h-0 flex-col gap-1 overflow-y-auto overscroll-contain p-1.5"
      >
        {[...row.plans].reverse().map((item) => {
          const current = item.level === plan.level;
          return (
            <ToggleGroup.Item
              key={item.level}
              value={item.level}
              aria-label={levelLabel(item)}
              className={cx(
                "flex h-11 shrink-0 items-center justify-center rounded-lg text-base font-semibold tabular-nums transition-colors",
                current
                  ? "bg-primary text-primary-foreground shadow-sm ring-2 ring-primary ring-offset-2 ring-offset-card"
                  : "text-foreground hover:bg-accent",
                item.floor < 1 && !current && "text-muted-foreground",
              )}
            >
              {current && pending ? (
                <span
                  aria-hidden="true"
                  className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent motion-reduce:animate-none"
                />
              ) : (
                item.floor
              )}
            </ToggleGroup.Item>
          );
        })}
      </ToggleGroup.Root>
    </nav>
  );
}
