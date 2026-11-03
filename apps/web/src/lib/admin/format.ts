/**
 * Formatting for the admin console. Display only: every figure comes from
 * the API, and nothing here re-computes money.
 */

/** Minor digits per currency (ADR-012): KHR has none, USD and THB two. */
const MINOR_DIGITS: Readonly<Record<string, number>> = { KHR: 0, USD: 2, THB: 2 };

/** The console's time zone: every AUPP site is in Phnom Penh. */
export const CONSOLE_TIME_ZONE = "Asia/Phnom_Penh";

const numberLocale = (locale: string) => (locale === "km" ? "km-KH" : "en-US");

/** `2000, "KHR"` → `2,000 KHR`; `150, "USD"` → `1.50 USD`. */
export function formatMoney(amountMinor: number, currency: string, locale = "en"): string {
  const digits = MINOR_DIGITS[currency] ?? 2;
  const text = (amountMinor / 10 ** digits).toLocaleString(numberLocale(locale), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${text} ${currency}`;
}

/** `0.2542` → `25.4%`. */
export function formatPercent(value: number, locale = "en"): string {
  return value.toLocaleString(numberLocale(locale), {
    style: "percent",
    minimumFractionDigits: 0,
    maximumFractionDigits: 1,
  });
}

export function formatCount(value: number, locale = "en"): string {
  return value.toLocaleString(numberLocale(locale));
}

/** A date in Phnom Penh time, or `—` for a value that is not a date. */
export function formatDate(value: string | Date, locale = "en"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(numberLocale(locale), {
    timeZone: CONSOLE_TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** A date and time in Phnom Penh time. */
export function formatDateTime(value: string | Date, locale = "en"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(numberLocale(locale), {
    timeZone: CONSOLE_TIME_ZONE,
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** `YYYY-MM-DD` of a date, in Phnom Penh time (for date inputs). */
export function dateInputValue(value: Date): string {
  return value.toLocaleDateString("en-CA", { timeZone: CONSOLE_TIME_ZONE });
}

/**
 * The API period for a date filter: `from` at 00:00 Phnom Penh time, `to`
 * the **end** of the chosen day (the API's `to` is exclusive). Invalid or
 * missing dates are left out, so the API applies its own default.
 */
export function periodFromDates(
  from: string | undefined,
  to: string | undefined,
): { from?: string; to?: string } {
  const valid = (value: string | undefined) =>
    value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
  const start = valid(from);
  const end = valid(to);
  const period: { from?: string; to?: string } = {};
  if (start) period.from = new Date(`${start}T00:00:00+07:00`).toISOString();
  if (end) {
    const next = new Date(`${end}T00:00:00+07:00`);
    next.setUTCDate(next.getUTCDate() + 1);
    period.to = next.toISOString();
  }
  return period;
}
