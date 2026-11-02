/**
 * Formatting and date-range helpers for the admin console.
 *
 * The console shows money in integer minor units and dates as calendar days.
 * Both conversions happen here, once, so no page invents its own rule. The
 * currency is never assumed: the API sends it per figure, and the console
 * formats each figure with the currency it came with.
 */

/** One day in milliseconds. */
const DAY_MS = 86_400_000;

/** The maximum platform-wide range, in days — ADMIN-014. */
export const MAX_RANGE_DAYS = 366;

/** A `YYYY-MM-DD` calendar value. */
export type DateInput = string;

/** A resolved range: what the page shows and what the API receives. */
export interface ResolvedRange {
  /** The inclusive start date shown in the picker. */
  fromInput: DateInput;
  /** The inclusive end date shown in the picker. */
  toInput: DateInput;
  /** The ISO-8601 instant sent as `from` (inclusive). */
  from: string;
  /** The ISO-8601 instant sent as `to` (exclusive). */
  to: string;
  /** The inclusive span, in days. */
  days: number;
}

/** The result of resolving a user-supplied range. */
export type RangeResolution =
  { ok: true; range: ResolvedRange } | { ok: false; error: "invalidRange" | "tooLong" };

/** Format a `Date` as a `YYYY-MM-DD` UTC calendar day. */
export function toDateInput(date: Date): DateInput {
  return date.toISOString().slice(0, 10);
}

/** Today, as a UTC `YYYY-MM-DD` value. */
export function todayInput(now: Date = new Date()): DateInput {
  return toDateInput(now);
}

/** The default range: the last 30 days, inclusive of today. */
export function defaultRange(
  now: Date = new Date(),
  days = 30,
): { from: DateInput; to: DateInput } {
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const start = end - (days - 1) * DAY_MS;

  return { from: toDateInput(new Date(start)), to: toDateInput(new Date(end)) };
}

/**
 * Parse a `YYYY-MM-DD` value as UTC midnight.
 *
 * Returns `null` for anything that is not a real calendar day — including
 * `2026-02-30`, which `Date` would silently roll over.
 */
export function parseDateInput(value: string | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }

  const [year, month, day] = value.split("-").map(Number) as [number, number, number];
  const timestamp = Date.UTC(year, month - 1, day);
  const date = new Date(timestamp);

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

/**
 * Resolve the `from`/`to` search parameters into an API range.
 *
 * The picker is inclusive on both ends; the API is `from` inclusive, `to`
 * exclusive. The conversion happens exactly here. A range longer than
 * {@link MAX_RANGE_DAYS}, a reversed range, or a range that reaches into the
 * future is rejected (ADMIN-014); the API rejects it too, and the page still
 * handles that 400.
 */
export function resolveDateRange(
  fromRaw: string | undefined,
  toRaw: string | undefined,
  now: Date = new Date(),
): RangeResolution {
  const from = parseDateInput(fromRaw);
  const to = parseDateInput(toRaw);

  if (!from || !to) {
    return { ok: false, error: "invalidRange" };
  }

  if (from.getTime() > to.getTime()) {
    return { ok: false, error: "invalidRange" };
  }

  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());

  if (to.getTime() > today) {
    return { ok: false, error: "invalidRange" };
  }

  const days = Math.round((to.getTime() - from.getTime()) / DAY_MS) + 1;

  if (days > MAX_RANGE_DAYS) {
    return { ok: false, error: "tooLong" };
  }

  return {
    ok: true,
    range: {
      fromInput: fromRaw as string,
      toInput: toRaw as string,
      from: from.toISOString(),
      // The API's `to` is exclusive, so the inclusive picker date plus one day
      // is the instant just after the selected day.
      to: new Date(to.getTime() + DAY_MS).toISOString(),
      days,
    },
  };
}

/**
 * Format an amount in integer minor units.
 *
 * `minor / 100` is only a display conversion — the API is the authority on
 * the amount, and nothing is ever summed in the console across currencies.
 */
export function formatMoney(minor: number, currency: string, locale: string): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(minor / 100);
  } catch {
    // An unexpected currency code must not blank the whole panel.
    return `${(minor / 100).toLocaleString(locale)} ${currency}`;
  }
}

/** Format a 0..1 ratio as a percentage. */
export function formatPercent(ratio: number, locale: string): string {
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(Number.isFinite(ratio) ? ratio : 0);
}

/** Format an integer with the locale's grouping. */
export function formatNumber(value: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(value);
}

/** Format an ISO instant as a date. */
export function formatDate(value: string, locale: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
}

/** Format an ISO instant as a date and time. */
export function formatDateTime(value: string, locale: string): string {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/**
 * Format a period label.
 *
 * The API sends `YYYY-MM-DD` for daily buckets and `YYYY-MM` for monthly
 * ones. Anything else is shown as-is rather than guessed at.
 */
export function formatPeriod(period: string, locale: string): string {
  if (/^\d{4}-\d{2}$/.test(period)) {
    const [year, month] = period.split("-").map(Number) as [number, number];
    return new Intl.DateTimeFormat(locale, { year: "numeric", month: "short" }).format(
      new Date(Date.UTC(year, month - 1, 1)),
    );
  }

  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) {
    return formatDate(`${period}T00:00:00.000Z`, locale);
  }

  return period;
}
