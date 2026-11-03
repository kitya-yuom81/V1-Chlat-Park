/**
 * What the tablet says when a scan or an action is refused. Pure — shared by
 * the server actions and the screens, and unit-tested.
 *
 * The API answers a refused scan with one of the tablet's security states
 * (`SCAN_*`, ADR-014 §8). Each has its own title and advice in the message
 * catalogue under `guard.errors.<key>`; anything else falls back to a
 * general message, so a new API code never shows a raw code to a guard.
 */

/** What an action answers: the data, or the API's error code for the screen. */
export type GuardActionResult<T> =
  { ok: true; data: T } | { ok: false; code: string; message: string; requestId: string | null };

/** The code an action returns when the session has expired (the screen renews it). */
export const SIGNED_OUT = "AUTH_SIGNED_OUT";

/** An opaque one-time token: 32 random bytes, base64url (43 characters). */
export function isOpaqueToken(value: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(value);
}

/** The error keys the catalogue has a title and advice for. */
export const ERROR_KEYS = [
  "qrInvalid",
  "qrExpired",
  "alreadyCheckedIn",
  "alreadyCheckedOut",
  "notVerified",
  "unpaid",
  "mismatch",
  "notAuthorized",
  "passLost",
  "network",
  "alreadyReviewed",
  "notFound",
  "notActive",
  "forbidden",
  "unknown",
] as const;
export type ErrorKey = (typeof ERROR_KEYS)[number];

const BY_CODE: Readonly<Record<string, ErrorKey>> = {
  SCAN_QR_INVALID: "qrInvalid",
  VALIDATION_FAILED: "qrInvalid",
  SCAN_QR_EXPIRED: "qrExpired",
  DEVICE_LINK_EXPIRED: "qrExpired",
  SCAN_ALREADY_CHECKED_IN: "alreadyCheckedIn",
  SCAN_ALREADY_CHECKED_OUT: "alreadyCheckedOut",
  SCAN_MOTORCYCLE_NOT_VERIFIED: "notVerified",
  SCAN_UNPAID_FEE: "unpaid",
  SCAN_MOTORCYCLE_MISMATCH: "mismatch",
  SCAN_RIDER_NOT_AUTHORIZED: "notAuthorized",
  SCAN_EXIT_PASS_LOST: "passLost",
  SERVICE_UNAVAILABLE: "network",
  RATE_LIMITED: "network",
  INTERNAL_ERROR: "network",
  REGISTRATION_ALREADY_REVIEWED: "alreadyReviewed",
  REGISTRATION_NOT_FOUND: "notFound",
  PARK_SESSION_NOT_FOUND: "notFound",
  NOT_FOUND: "notFound",
  EXIT_NOT_ACTIVE: "notActive",
  AUTHZ_PERMISSION_DENIED: "forbidden",
  AUTHZ_SCOPE_DENIED: "forbidden",
};

/** The catalogue key for an API error code. */
export function errorKey(code: string): ErrorKey {
  return BY_CODE[code] ?? "unknown";
}

/**
 * Whether the guard must stop and call a supervisor rather than simply scan
 * again: the motorcycle may be leaving with the wrong person.
 */
export function needsSupervisor(key: ErrorKey): boolean {
  return key === "mismatch" || key === "notAuthorized" || key === "passLost";
}
