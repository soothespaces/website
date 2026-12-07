import type { ContrastSetting, MotionSetting, TextSetting, ThemeSetting } from "@/lib/settings/model";
import type { ChoiceOption } from "./choice-group";

// The display choices, shared by Preferences and the welcome tour so both
// offer the same values under the same names.

export const THEME_OPTIONS = [
  { value: "system", label: "Same as device" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const satisfies readonly ChoiceOption[];

export const CONTRAST_OPTIONS = [
  { value: "system", label: "Same as device" },
  { value: "normal", label: "Standard" },
  { value: "more", label: "High contrast" },
] as const satisfies readonly ChoiceOption[];

export const TEXT_OPTIONS = [
  { value: "100", label: "Default", hint: "100%" },
  { value: "112.5", label: "Large", hint: "112.5%" },
  { value: "125", label: "Larger", hint: "125%" },
  { value: "150", label: "Largest", hint: "150%" },
] as const satisfies readonly ChoiceOption[];

export const MOTION_OPTIONS = [
  { value: "system", label: "Same as device" },
  { value: "reduce", label: "Reduce motion" },
] as const satisfies readonly ChoiceOption[];

export function themeFrom(value: string): ThemeSetting | null {
  return value === "system" || value === "light" || value === "dark" ? value : null;
}

export function contrastFrom(value: string): ContrastSetting | null {
  return value === "system" || value === "normal" || value === "more" ? value : null;
}

export function textFrom(value: string): TextSetting | null {
  if (value === "100") return 100;
  if (value === "112.5") return 112.5;
  if (value === "125") return 125;
  if (value === "150") return 150;
  return null;
}

export function motionFrom(value: string): MotionSetting | null {
  return value === "system" || value === "reduce" ? value : null;
}
