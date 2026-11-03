/**
 * The admin console's date-filter rules, checked before the API is asked.
 *
 * The API checks the same rules (ADMIN-014) and stays the authority; checking
 * here first lets a page say exactly what is wrong — in the reader's language
 * — instead of showing the API's error. The same function runs in the
 * browser (the filter form) and on the server (a hand-edited address).
 */

/** The longest period a report may cover, counting both the first and the last day. */
export const MAX_PERIOD_DAYS = 366;

/** Why a period cannot be used. */
export type PeriodProblem = "badDate" | "reversed" | "tooLong";

const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` → midnight UTC of that calendar day, or `null` for anything else. */
function parseDay(value: string): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  // Date.UTC rolls 2026-02-31 over to 3 March; a real date round-trips.
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return time;
}

/**
 * The problem with a `from` / `to` pair of calendar days, or `null` when it
 * can be sent. Both ends are inclusive days; an empty or missing end means
 * "use the default" and is never a problem.
 */
export function periodProblem(from?: string | null, to?: string | null): PeriodProblem | null {
  const start = from ? parseDay(from) : undefined;
  const end = to ? parseDay(to) : undefined;
  if (start === null || end === null) return "badDate";
  if (start === undefined || end === undefined) return null;
  if (end < start) return "reversed";
  if ((end - start) / DAY_MS + 1 > MAX_PERIOD_DAYS) return "tooLong";
  return null;
}
