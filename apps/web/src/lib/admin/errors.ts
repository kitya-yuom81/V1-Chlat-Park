import { ApiError } from "../api/client";

/**
 * The console's error vocabulary.
 *
 * The API's `error.code` is the stable value; this module maps it to a
 * catalogue key. The console never renders `error.message` as its headline —
 * that text is for humans and may be reworded (docs/admin-api-contract.md
 * §1.2). The request id is kept so a support request can be traced.
 */

/** The error keys the console knows how to render. */
export type AdminErrorKey =
  | "sessionRequired"
  | "sessionExpired"
  | "forbidden"
  | "validation"
  | "notFound"
  | "conflict"
  | "rateLimited"
  | "unavailable"
  | "network"
  | "unknown";

/** A failure, reduced to what the UI needs. */
export interface AdminFailure {
  key: AdminErrorKey;
  /** The API's correlation id, when it sent one. */
  requestId?: string;
  /** A human-readable detail, usually a validation issue. */
  details?: string;
}

/** The API error codes that map to a specific message, in priority order. */
const CODE_KEYS: Readonly<Record<string, AdminErrorKey>> = {
  AUTH_TOKEN_EXPIRED: "sessionExpired",
  AUTH_TOKEN_INVALID: "sessionExpired",
  AUTH_TOKEN_MISSING: "sessionRequired",
  AUTH_UNAUTHENTICATED: "sessionRequired",
  AUTHZ_PERMISSION_DENIED: "forbidden",
  AUTHZ_SCOPE_DENIED: "forbidden",
  VALIDATION_FAILED: "validation",
  NOT_FOUND: "notFound",
  CONFLICT: "conflict",
  RATE_LIMITED: "rateLimited",
  SERVICE_UNAVAILABLE: "unavailable",
  INTERNAL_ERROR: "unavailable",
};

/**
 * Turn the raw `details` payload into a single line.
 *
 * The contract's validation `details` is a list of `{ path, code, message }`
 * objects. The first few are enough for the inline message; the API message
 * itself is not used for the headline.
 */
function describeDetails(details: unknown): string | undefined {
  if (!Array.isArray(details)) {
    return undefined;
  }

  const issues = details
    .slice(0, 3)
    .map((issue) => {
      if (!issue || typeof issue !== "object") return null;
      const record = issue as Record<string, unknown>;
      const path = typeof record["path"] === "string" ? record["path"] : null;
      const message = typeof record["message"] === "string" ? record["message"] : null;
      if (!message) return null;
      return path ? `${path}: ${message}` : message;
    })
    .filter((issue): issue is string => issue !== null);

  return issues.length > 0 ? issues.join(" · ") : undefined;
}

/**
 * Map any thrown value to an {@link AdminFailure}.
 *
 * A non-`ApiError` is a transport failure (the API is down, DNS failed, the
 * response was not JSON): the console reports "the API could not be reached"
 * rather than inventing an error code.
 */
export function failureFromError(error: unknown): AdminFailure {
  if (!(error instanceof ApiError)) {
    return { key: "network" };
  }

  const key = CODE_KEYS[error.code];

  if (key) {
    return { key, requestId: error.requestId, details: describeDetails(error.details) };
  }

  // The status is a fallback for a code the console does not know yet. The
  // order matters: a 403 must never be shown as "not found".
  if (error.status === 401) {
    return { key: "sessionExpired", requestId: error.requestId };
  }
  if (error.status === 403) {
    return { key: "forbidden", requestId: error.requestId };
  }
  if (error.status === 404) {
    return { key: "notFound", requestId: error.requestId };
  }
  if (error.status === 409) {
    return { key: "conflict", requestId: error.requestId };
  }
  if (error.status === 429) {
    return { key: "rateLimited", requestId: error.requestId };
  }
  if (error.status === 503) {
    return { key: "unavailable", requestId: error.requestId };
  }

  return { key: "unknown", requestId: error.requestId };
}
