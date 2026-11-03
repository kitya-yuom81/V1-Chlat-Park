/**
 * Rider-side helpers that need no server: error messages, the phone number,
 * the plate. Shared by the server actions and the pages, and unit-tested.
 */

/** What an action answers: the data, or the API's error code for the page. */
export type RiderActionResult<T> =
  | {
      ok: true;
      data: T;
      /** The server's clock when it answered (ms), to read expiry times on the phone. */
      serverTime?: number;
    }
  | { ok: false; code: string; message: string };

/**
 * An expiry time from the API, moved onto the phone's clock.
 *
 * QR codes and passes expire by the server's clock. A phone whose clock is a
 * few minutes off would otherwise show a fresh exit pass as "expired" (or an
 * expired one as valid). `serverTime` is the server's clock when it answered;
 * the difference to the phone's clock at that moment is removed.
 */
export function onPhoneClock(
  expiresAt: string,
  serverTime?: number,
  phoneNow = Date.now(),
): string {
  const at = Date.parse(expiresAt);
  if (Number.isNaN(at) || serverTime === undefined) return expiresAt;
  return new Date(at - serverTime + phoneNow).toISOString();
}

/** The code an action returns when the member's session has ended. */
export const SIGNED_OUT = "AUTH_SIGNED_OUT";

/** The keys the catalogue has a message for (`rider.errors.<key>`). */
export const RIDER_ERROR_KEYS = [
  "phoneTaken",
  "plateTaken",
  "plateNotFound",
  "invalid",
  "badImage",
  "tooBig",
  "rateLimited",
  "network",
  "notFound",
  "alreadyCheckedIn",
  "notParked",
  "paymentPending",
  "alreadyPaid",
  "unpaid",
  "expired",
  "recoveryFailed",
  "siteClosed",
  "unknown",
] as const;
export type RiderErrorKey = (typeof RIDER_ERROR_KEYS)[number];

const BY_CODE: Readonly<Record<string, RiderErrorKey>> = {
  MEMBER_PHONE_TAKEN: "phoneTaken",
  MOTORCYCLE_ALREADY_REGISTERED: "plateTaken",
  MOTORCYCLE_NOT_FOUND: "plateNotFound",
  VALIDATION_FAILED: "invalid",
  UPLOAD_INVALID_IMAGE: "badImage",
  SEC_REQUEST_TOO_LARGE: "tooBig",
  RATE_LIMITED: "rateLimited",
  SERVICE_UNAVAILABLE: "network",
  INTERNAL_ERROR: "network",
  NOT_FOUND: "notFound",
  PARK_SESSION_NOT_FOUND: "notFound",
  PARK_SITE_NOT_FOUND: "notFound",
  SCAN_ALREADY_CHECKED_IN: "alreadyCheckedIn",
  EXIT_NOT_ACTIVE: "notParked",
  EXIT_PAYMENT_PENDING: "paymentPending",
  PAYMENT_ALREADY_SETTLED: "alreadyPaid",
  SCAN_UNPAID_FEE: "unpaid",
  SCAN_QR_EXPIRED: "expired",
  GUEST_CREDENTIAL_INVALID: "recoveryFailed",
  PARK_DUPLICATE_ACTIVE_SESSION: "alreadyCheckedIn",
  PARK_INVALID_TRANSITION: "siteClosed",
};

/** The catalogue key for an API error code; never a raw code. */
export function riderErrorKey(code: string): RiderErrorKey {
  return BY_CODE[code] ?? "unknown";
}

/**
 * A Cambodian mobile number as the API wants it (E.164), from what a rider
 * types: `012 345 678`, `12345678`, `+855 12 345 678` → `+85512345678`.
 * `null` when it cannot be a phone number.
 */
export function toE164(typed: string): string | null {
  const raw = typed.replace(/[\s().-]/g, "");
  if (/^\+[1-9]\d{6,14}$/.test(raw)) return raw;
  const digits = raw
    .replace(/^00/, "+")
    .replace(/^\+?855/, "")
    .replace(/^0/, "");
  if (!/^[1-9]\d{7,8}$/.test(digits)) return null;
  return `+855${digits}`;
}

/** A plate as the rider typed it, tidied: trimmed and upper case. */
export function tidyPlate(typed: string): string {
  return typed.trim().toUpperCase().replace(/\s+/g, " ");
}

/** A recovery code typed loosely (`7k3m 9qx4`) → `7K3M-9QX4`. */
export function tidyRecoveryCode(typed: string): string {
  const compact = typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return compact.length === 8
    ? `${compact.slice(0, 4)}-${compact.slice(4)}`
    : typed.trim().toUpperCase();
}

/** The badge colour of a registration's status. */
export function statusTone(
  status: "PENDING" | "APPROVED" | "REJECTED" | "REVOKED",
): "green" | "amber" | "red" | "slate" {
  return status === "APPROVED"
    ? "green"
    : status === "PENDING"
      ? "amber"
      : status === "REJECTED"
        ? "red"
        : "slate";
}

/** The catalogue key of a parking session's status (`rider.status.<key>`). */
export function sessionStatusKey(status: string): string {
  const camel = status
    .toLowerCase()
    .replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
  return `session${camel[0]?.toUpperCase() ?? ""}${camel.slice(1)}`;
}
