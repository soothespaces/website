"use client";

import { ToggleGroup } from "radix-ui";
import { Fragment, useId } from "react";
import { levelLabel } from "../floor-wings";
import type { FloorPlan } from "../use-floor-index";

// Plans in rows, one per wing. A building with one wing is a single row.
export function levelRows(floors: readonly FloorPlan[]): { label: string | null; plans: FloorPlan[] }[] {
  const rows: { label: string | null; key: string; plans: FloorPlan[] }[] = [];
  for (const plan of floors) {
    const key = plan.wing?.code ?? "";
    const row = rows.find((item) => item.key === key);
    if (row) row.plans.push(plan);
    else rows.push({ key, label: plan.wing?.label ?? null, plans: [plan] });
  }
  return rows.map(({ label, plans }) => ({ label, plans }));
}

// Picks which floor plan the map draws for a building. "Off" hides it. A
// building drawn on several footprints (Hatcher North and South) lists each
// wing's levels on its own row, since the wings' levels don't line up.
export function FloorSwitcher({
  floors,
  level,
  onChange,
}: {
  floors: FloorPlan[];
  level: string | null;
  onChange: (level: string | null) => void;
}) {
  const labelId = useId();
  const item =
    "flex h-11 min-w-11 items-center justify-center rounded-md border border-input px-3 text-sm font-medium hover:bg-accent data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground";
  const rows = levelRows(floors);
  const wings = rows.some((row) => row.label);
  return (
    <div className="flex flex-col gap-2">
      <span id={labelId} className="text-sm font-medium">
        Floor plan
      </span>
      <ToggleGroup.Root
        type="single"
        aria-labelledby={labelId}
        value={level ?? "off"}
        // Radix sends "" when the pressed item is pressed again; keep it on.
        onValueChange={(value) => value && onChange(value === "off" ? null : value)}
        className={wings ? "flex flex-col gap-2" : "flex flex-wrap gap-1.5"}
      >
        {rows.map((row) => {
          const buttons = row.plans.map((plan) => (
            <ToggleGroup.Item key={plan.level} value={plan.level} aria-label={levelLabel(plan)} className={item}>
              {plan.floor}
            </ToggleGroup.Item>
          ));
          if (!row.label) return <Fragment key="floors">{buttons}</Fragment>;
          return (
            // The label keeps its own column, so a long wing (South 0 to 9)
            // wraps under its own levels, not under the label.
            <div key={row.label} className="flex items-start gap-1.5">
              <span aria-hidden="true" className="flex h-11 w-12 shrink-0 items-center text-sm text-muted-foreground">
                {row.label}
              </span>
              <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">{buttons}</div>
            </div>
          );
        })}
        {wings ? (
          <div className="flex pl-[3.375rem]">
            <ToggleGroup.Item value="off" className={item}>
              Off
            </ToggleGroup.Item>
          </div>
        ) : (
          <ToggleGroup.Item value="off" className={item}>
            Off
          </ToggleGroup.Item>
        )}
      </ToggleGroup.Root>
    </div>
  );
}
