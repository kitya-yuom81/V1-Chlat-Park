import type { ParkingSite } from "@chlat/contracts";

/** The `parking_sites` columns the API returns. */
export interface SiteRow {
  id: string;
  ownerId: string;
  code: string;
  name: string;
  address: string | null;
  timezone: string;
  currency: string;
  status: "active" | "deactivated";
  settingsJson: unknown;
  createdAt: Date;
  updatedAt: Date;
}

/** The Prisma `select` that loads exactly the columns of a `SiteRow`. */
export const SITE_SELECT = {
  id: true,
  ownerId: true,
  code: true,
  name: true,
  address: true,
  timezone: true,
  currency: true,
  status: true,
  settingsJson: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** Defaults for a site whose `settingsJson` does not set a value. */
const DEFAULT_ENTRY_CLAIM_TTL_SECONDS = 300;
const DEFAULT_GRACE_MINUTES = 0;

/**
 * A database row → the contract's `ParkingSite`.
 *
 * The database keeps the per-site settings in one JSON column
 * (`settingsJson`); the contract lifts the two the clients need to the top
 * level. A missing or malformed value falls back to the default. Dates stay
 * `Date` objects; the JSON response writes them as ISO-8601 strings.
 */
export function toParkingSite(row: SiteRow): ParkingSite {
  const settings = isRecord(row.settingsJson) ? row.settingsJson : {};

  return {
    id: row.id,
    ownerId: row.ownerId,
    name: row.name,
    code: row.code,
    address: row.address ?? "",
    timeZone: row.timezone,
    currency: row.currency,
    status: row.status,
    entryClaimTtlSeconds:
      positiveInt(settings["entryClaimTtlSeconds"]) ?? DEFAULT_ENTRY_CLAIM_TTL_SECONDS,
    graceMinutes: nonNegativeInt(settings["gracePeriodMinutes"]) ?? DEFAULT_GRACE_MINUTES,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInt(value: unknown): number | undefined {
  return Number.isInteger(value) && (value as number) > 0 ? (value as number) : undefined;
}

function nonNegativeInt(value: unknown): number | undefined {
  return Number.isInteger(value) && (value as number) >= 0 ? (value as number) : undefined;
}
