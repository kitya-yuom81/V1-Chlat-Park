/**
 * "Today" at a site, in the site's own time zone.
 *
 * The guard dashboard counts what happened today where the guard stands, not
 * in UTC: at 06:30 in Phnom Penh it is still 23:30 the day before in UTC, and
 * a UTC day would show yesterday evening's numbers until 07:00.
 */

/** The calendar day of `instant` in `timeZone`, as `YYYY-MM-DD`. */
export function localDate(instant: Date, timeZone: string): string {
  // en-CA formats as YYYY-MM-DD.
  return instant.toLocaleDateString("en-CA", { timeZone });
}

/** How far `timeZone` is ahead of UTC at `instant`, in milliseconds. */
function offsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    value("year"),
    value("month") - 1,
    value("day"),
    value("hour"),
    value("minute"),
    value("second"),
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * The instant the site's current day began, and the date it is.
 *
 * Midnight is found from the offset in force at `now`; a time zone that
 * changes its offset during the night (daylight saving) would be off by that
 * change for a few hours. Cambodia has no daylight saving.
 */
export function startOfLocalDay(now: Date, timeZone: string): { date: string; start: Date } {
  const date = localDate(now, timeZone);
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const midnightAsUtc = Date.UTC(year, month - 1, day);
  return { date, start: new Date(midnightAsUtc - offsetMs(now, timeZone)) };
}
