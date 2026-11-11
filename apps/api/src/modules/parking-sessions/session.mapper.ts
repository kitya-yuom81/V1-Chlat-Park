import type { ParkingSession } from "@chlat/contracts";

/** The `parking_sessions` columns the API returns. */
export interface SessionRow {
  id: string;
  siteId: string;
  plateIdOriginal: string;
  plateProvince: string;
  plateIdNormalized: string;
  entryMethod: ParkingSession["entryMethod"];
  status: ParkingSession["status"];
  entryAt: Date | null;
  exitAt: Date | null;
  pricingPolicyId: string | null;
  pricingPolicyVersion: number | null;
  feeAmountMinor: number | null;
  feeCurrency: string | null;
  completedByGuardId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** The Prisma `select` that loads exactly the columns of a `SessionRow`. */
export const SESSION_SELECT = {
  id: true,
  siteId: true,
  plateIdOriginal: true,
  plateProvince: true,
  plateIdNormalized: true,
  entryMethod: true,
  status: true,
  entryAt: true,
  exitAt: true,
  pricingPolicyId: true,
  pricingPolicyVersion: true,
  feeAmountMinor: true,
  feeCurrency: true,
  completedByGuardId: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * A database row → the contract's `ParkingSession`.
 *
 * The database records *which guard profile* completed the exit
 * (`completedByGuardId`); the contract speaks about *users*
 * (`completedByUserId`). The caller passes the guard → user lookup.
 *
 * Dates stay `Date` objects: the contract's date fields parse *to* `Date`,
 * and the JSON response writes them as ISO-8601 strings.
 *
 * The plate digest is never returned: it is an analytics key, not data a
 * client needs.
 */
export function toParkingSession(
  row: SessionRow,
  userIdByGuardId: ReadonlyMap<string, string>,
): ParkingSession {
  return {
    id: row.id,
    siteId: row.siteId,
    plateIdOriginal: row.plateIdOriginal,
    plateProvince: row.plateProvince,
    plateIdNormalized: row.plateIdNormalized,
    entryMethod: row.entryMethod,
    status: row.status,
    entryAt: row.entryAt,
    exitAt: row.exitAt,
    completedByUserId: row.completedByGuardId
      ? (userIdByGuardId.get(row.completedByGuardId) ?? null)
      : null,
    pricingPolicyId: row.pricingPolicyId,
    pricingPolicyVersion: row.pricingPolicyVersion,
    feeAmountMinor: row.feeAmountMinor,
    feeCurrency: row.feeCurrency,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
