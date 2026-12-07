"use client";

import { RadioGroup } from "radix-ui";
import { useId, type ReactNode } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import type { TourOption } from "./copy";

// Big, tappable answers for the welcome tour: a name and one sentence each.
// One answer is a radio group (arrow keys move, one tab stop); several is a
// group of checkboxes. Both look like Preferences' choice cards, and a
// selected card shows a filled dot or a tick as well as a border, so it never
// depends on color alone.

const CARD =
  "flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-input px-3 py-2.5 hover:bg-accent data-[checked=true]:border-primary data-[checked=true]:bg-primary/10";

const COLUMNS = {
  1: "grid gap-2",
  2: "grid gap-2 sm:grid-cols-2",
} as const;

function Legend({ id, legend, hint }: { id: string; legend: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <h3 id={id} className="text-base">
        {legend}
      </h3>
      {hint ? (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

type GroupLabel =
  /** Shown as an h3 above the cards. */
  | { legend: string; hint?: string; labelledBy?: never }
  /** The step's own heading already asks the question. */
  | { legend?: never; hint?: never; labelledBy: string };

export function ChoiceCards<T extends string>({
  options,
  value,
  onValueChange,
  columns = 1,
  icons,
  ...label
}: GroupLabel & {
  options: readonly TourOption<T>[];
  /** Empty while settings load, so nothing looks chosen early. */
  value: T | "";
  onValueChange: (value: T) => void;
  columns?: keyof typeof COLUMNS;
  icons?: Partial<Record<T, ReactNode>>;
}) {
  const id = useId();
  const legendId = `${id}-legend`;
  return (
    <div className="flex flex-col gap-2">
      {label.legend ? <Legend id={legendId} legend={label.legend} hint={label.hint} /> : null}
      <RadioGroup.Root
        aria-labelledby={label.legend ? legendId : label.labelledBy}
        aria-describedby={label.hint ? `${legendId}-hint` : undefined}
        value={value}
        onValueChange={(next) => {
          const option = options.find((item) => item.value === next);
          if (option) onValueChange(option.value);
        }}
        className={COLUMNS[columns]}
      >
        {options.map((option) => {
          const itemId = `${id}-${option.value}`;
          const selected = value === option.value;
          return (
            <label key={option.value} htmlFor={itemId} data-checked={selected ? "true" : undefined} className={CARD}>
              <RadioGroup.Item
                id={itemId}
                value={option.value}
                aria-labelledby={`${itemId}-name`}
                aria-describedby={`${itemId}-hint`}
                className="mt-1 flex size-4 shrink-0 items-center justify-center rounded-full border border-input bg-background data-[state=checked]:border-primary"
              >
                <RadioGroup.Indicator className="size-2 rounded-full bg-primary" />
              </RadioGroup.Item>
              <CardTextWithHintId id={itemId} option={option} icon={icons?.[option.value]} />
            </label>
          );
        })}
      </RadioGroup.Root>
    </div>
  );
}

// The sentence is the radio's description, so a screen reader reads the
// name first and the detail after it.
function CardTextWithHintId<T extends string>({
  id,
  option,
  icon,
}: {
  id: string;
  option: TourOption<T>;
  icon?: ReactNode;
}) {
  return (
    <span className="flex min-w-0 flex-col">
      <span className="flex items-center gap-2 font-medium">
        {icon}
        <span id={`${id}-name`}>{option.label}</span>
      </span>
      <span id={`${id}-hint`} className="text-sm text-muted-foreground">
        {option.hint}
      </span>
    </span>
  );
}

export function CheckCards<T extends string>({
  legend,
  hint,
  options,
  value,
  onValueChange,
  columns = 1,
  disabled = false,
}: {
  legend: string;
  hint?: string;
  options: readonly TourOption<T>[];
  value: readonly T[];
  onValueChange: (value: T[]) => void;
  columns?: keyof typeof COLUMNS;
  disabled?: boolean;
}) {
  const id = useId();
  const legendId = `${id}-legend`;
  return (
    <div
      role="group"
      aria-labelledby={legendId}
      aria-describedby={hint ? `${legendId}-hint` : undefined}
      className="flex flex-col gap-2"
    >
      <Legend id={legendId} legend={legend} hint={hint} />
      <div className={COLUMNS[columns]}>
        {options.map((option) => {
          const itemId = `${id}-${option.value}`;
          const checked = value.includes(option.value);
          return (
            <label key={option.value} htmlFor={itemId} data-checked={checked ? "true" : undefined} className={CARD}>
              <Checkbox
                id={itemId}
                checked={checked}
                disabled={disabled}
                aria-labelledby={`${itemId}-name`}
                aria-describedby={`${itemId}-hint`}
                className="mt-0.5"
                onCheckedChange={(next) => {
                  const rest = value.filter((item) => item !== option.value);
                  onValueChange(next === true ? [...rest, option.value] : rest);
                }}
              />
              <CardTextWithHintId id={itemId} option={option} />
            </label>
          );
        })}
      </div>
    </div>
  );
}
