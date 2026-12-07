import { WEEKDAY_NAMES } from "@/lib/detroit";

/** A period behind one or more rows on the week list. */
export type HoursSourcePeriod = {
  label: string | null;
  validFrom: string;
  validUntil: string;
  source: string;
};

const SOURCE_CREDIT: Record<string, string> = {
  um_library: "the U-M Library",
  google: "Google Maps",
};

const SHORT_DAY: Record<string, string> = {
  Sun: "Sunday",
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
};

/** "Aug 30". The year stays off; a semester runs across New Year. */
export function formatPeriodDate(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  if (!year || !month || !day) return date;
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

/**
 * Who published a period's hours. Seeded `manual` rows name their publisher
 * in the label: "Regular hours (University Unions)".
 */
function creditFor(period: HoursSourcePeriod): string {
  if (period.source === "manual") return /\(([^)]+)\)$/.exec(period.label ?? "")?.[1] ?? "the source listed";
  return SOURCE_CREDIT[period.source] ?? period.source;
}

/** A regular week with no end date: Google's, or one copied from a page like ITS's. */
function isRegularWeek(period: HoursSourcePeriod): boolean {
  return period.source === "google" || (period.source === "manual" && /^Regular hours \(/.test(period.label ?? ""));
}

function periodRange(period: HoursSourcePeriod): string | null {
  // A regular week's valid_from/valid_until is the cache window, not a real term.
  if (isRegularWeek(period)) return null;
  const start = formatPeriodDate(period.validFrom);
  if (period.validFrom === period.validUntil) return start;
  return `${start} – ${formatPeriodDate(period.validUntil)}`;
}

/** The label without a trailing "(Google Maps)" that the "From" line already says. */
function periodLabel(period: HoursSourcePeriod): string | null {
  const label = period.label?.trim();
  if (!label) return null;
  const credit = creditFor(period);
  const suffix = ` (${credit})`;
  return label.endsWith(suffix) ? label.slice(0, -suffix.length) : label;
}

function periodLine(period: HoursSourcePeriod): string {
  const range = periodRange(period);
  const label = periodLabel(period);
  if (label && range) return `${label}, ${range}.`;
  if (label) return `${label}.`;
  if (range) return `${range}.`;
  return "";
}

/**
 * "Fall and winter semester hours, Aug 30 – May 8. From the U-M Library."
 * Periods are named in date order. A one-day range is a single date.
 * Several periods share one "From" line when they share a source.
 */
export function hoursSourceNote(periods: readonly HoursSourcePeriod[]): string | null {
  if (!periods.length) return null;
  const ordered = [...periods].sort(
    (a, b) =>
      a.validFrom.localeCompare(b.validFrom) ||
      a.validUntil.localeCompare(b.validUntil) ||
      (a.label ?? "").localeCompare(b.label ?? ""),
  );
  const lines = ordered.map(periodLine).filter((line) => line.length > 0);
  if (!lines.length) return null;
  const credits = [...new Set(ordered.filter((period) => period.source.length > 0).map(creditFor))];
  if (credits.length === 0) return lines.join(" ");
  if (credits.length === 1) return `${lines.join(" ")} From ${credits[0]}.`;
  return ordered
    .map((period) => {
      const line = periodLine(period);
      if (!line) return "";
      return period.source ? `${line} From ${creditFor(period)}.` : line;
    })
    .filter((line) => line.length > 0)
    .join(" ");
}

/** The accent headline. "Open 24 hours" gains "today"; other statuses pass through. */
export function statusHeadline(status: string | null): string {
  if (!status) return "Hours not listed";
  if (status === "Open 24 hours") return "Open 24 hours today";
  return status;
}

/** Headlines that don't say when it closes, so the screen adds "Next close: …". */
export function headlineNeedsClose(headline: string | null): boolean {
  return headline === "Open 24 hours today" || headline === "Open overnight";
}

/** "Closes Fri 6 PM" → "Next close: Friday 6 PM". */
export function nextCloseLine(close: string | null): string | null {
  if (!close) return null;
  const match = /^Closes ([A-Za-z]+) (.+)$/.exec(close);
  if (!match) return null;
  const day = SHORT_DAY[match[1]!] ?? match[1];
  return `Next close: ${day} ${match[2]}`;
}

/** "Tuesday · today" on the current row, otherwise the weekday name. */
export function weekDayLabel(day: string, today: boolean): string {
  return today ? `${day} · today` : day;
}

/** Day picker labels: "Tuesdays" for the weekday Google's curve describes. */
export const BUSY_DAY_OPTIONS = WEEKDAY_NAMES.map((name, weekday) => ({
  value: String(weekday),
  label: `${name}s`,
}));
