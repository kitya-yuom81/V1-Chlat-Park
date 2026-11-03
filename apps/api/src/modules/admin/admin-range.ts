import { ApiException } from "../../common/errors/api-exception.js";

/** The longest period a platform report may cover (ADMIN-014). */
export const MAX_RANGE_DAYS = 366;

const DAY_MS = 24 * 60 * 60 * 1000;

/** The time zone the platform's day, week and month buckets are cut in. */
export const REPORT_TIME_ZONE = "Asia/Phnom_Penh";

export interface ReportRange {
  from: Date;
  to: Date;
}

/**
 * The period of a platform report: `from` inclusive, `to` exclusive.
 *
 * A missing `to` is now; a missing `from` is `defaultDays` before `to`. The
 * API is the authority on the limits, whatever the console's date picker
 * allows.
 *
 * @throws {ApiException} `VALIDATION_FAILED` when `from` is not before `to`,
 *         or the period is longer than 366 days. `details` names the field.
 */
export function resolveRange(
  input: { from?: Date | undefined; to?: Date | undefined },
  defaultDays: number,
  now = new Date(),
): ReportRange {
  const to = input.to ?? now;
  const from = input.from ?? new Date(to.getTime() - defaultDays * DAY_MS);

  if (from.getTime() >= to.getTime()) {
    throw new ApiException("VALIDATION_FAILED", "`from` must be before `to`.", [
      { path: "from", code: "range_reversed", message: "`from` must be before `to`" },
    ]);
  }
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY_MS) {
    throw new ApiException("VALIDATION_FAILED", `The period is at most ${MAX_RANGE_DAYS} days.`, [
      {
        path: "to",
        code: "range_too_long",
        message: `The period is at most ${MAX_RANGE_DAYS} days`,
      },
    ]);
  }
  return { from, to };
}

/** `part / whole`, 0 when there is no whole, rounded to 4 places and kept in [0, 1]. */
export function ratio(part: number, whole: number): number {
  if (whole <= 0) return 0;
  return Math.min(1, Math.max(0, Math.round((part / whole) * 10_000) / 10_000));
}
