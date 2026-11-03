/**
 * Formatting for the guard tablet. Display only: every figure comes from the
 * API. Times are shown in the site's own time zone.
 */
export { formatMoney } from "../admin/format";

const numberLocale = (locale: string) => (locale === "km" ? "km-KH" : "en-US");

/** `08:42` (or `8:42 AM` in English) in the site's time zone. */
export function formatTime(value: string | Date, locale: string, timeZone: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleTimeString(numberLocale(locale), {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  });
}

/** `3 Nov, 08:42` in the site's time zone. */
export function formatDayTime(value: string | Date, locale: string, timeZone: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(numberLocale(locale), {
    timeZone,
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** The part of the day in the site's time zone, for the greeting. */
export function partOfDay(now: Date, timeZone: string): "morning" | "afternoon" | "evening" {
  const hour = Number(now.toLocaleString("en-US", { timeZone, hour: "numeric", hourCycle: "h23" }));
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}

/** Minutes → `{ hours, minutes }` for the "4h 26m" message. */
export function splitMinutes(total: number): { hours: number; minutes: number } {
  const safe = Math.max(0, Math.floor(total));
  return { hours: Math.floor(safe / 60), minutes: safe % 60 };
}
