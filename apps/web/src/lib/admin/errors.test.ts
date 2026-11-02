import { describe, expect, it } from "vitest";

import { ApiError } from "../api/client";
import { failureFromError } from "./errors";

/**
 * The mapping from the API's stable `error.code` to the console's catalogue.
 *
 * The contract (docs/admin-api-contract.md §3.3) makes `error.code` the value
 * clients branch on; `error.message` may be reworded at any time. A regression
 * here would show the wrong explanation for a failed request.
 */
describe("failureFromError", () => {
  it("maps the authorization codes", () => {
    expect(failureFromError(new ApiError("AUTHZ_PERMISSION_DENIED", "x", 403)).key).toBe(
      "forbidden",
    );
    expect(failureFromError(new ApiError("AUTHZ_SCOPE_DENIED", "x", 403)).key).toBe("forbidden");
  });

  it("distinguishes a missing session from an expired one", () => {
    expect(failureFromError(new ApiError("AUTH_TOKEN_MISSING", "x", 401)).key).toBe(
      "sessionRequired",
    );
    expect(failureFromError(new ApiError("AUTH_TOKEN_EXPIRED", "x", 401)).key).toBe(
      "sessionExpired",
    );
  });

  it("maps the remaining documented codes", () => {
    expect(failureFromError(new ApiError("VALIDATION_FAILED", "x", 400)).key).toBe("validation");
    expect(failureFromError(new ApiError("NOT_FOUND", "x", 404)).key).toBe("notFound");
    expect(failureFromError(new ApiError("CONFLICT", "x", 409)).key).toBe("conflict");
    expect(failureFromError(new ApiError("RATE_LIMITED", "x", 429)).key).toBe("rateLimited");
    expect(failureFromError(new ApiError("SERVICE_UNAVAILABLE", "x", 503)).key).toBe("unavailable");
  });

  it("falls back to the status for a code the console does not know", () => {
    expect(failureFromError(new ApiError("SOME_NEW_CODE", "x", 403)).key).toBe("forbidden");
    expect(failureFromError(new ApiError("SOME_NEW_CODE", "x", 404)).key).toBe("notFound");
  });

  it("never shows a 403 as a 404", () => {
    const failure = failureFromError(new ApiError("SOME_NEW_CODE", "x", 403));

    expect(failure.key).not.toBe("notFound");
  });

  it("treats a transport failure as a network error, not an invented code", () => {
    expect(failureFromError(new TypeError("fetch failed"))).toEqual({ key: "network" });
  });

  it("keeps the request id for support", () => {
    const failure = failureFromError(
      new ApiError("SERVICE_UNAVAILABLE", "x", 503, undefined, "01JB9Z0K8Q4M2N7P3R5T6V8W9X"),
    );

    expect(failure.requestId).toBe("01JB9Z0K8Q4M2N7P3R5T6V8W9X");
  });

  it("summarises the validation details without rendering a raw object", () => {
    const failure = failureFromError(
      new ApiError("VALIDATION_FAILED", "x", 400, [
        { path: "from", code: "invalid_date", message: "Expected a date" },
        { path: "to", code: "invalid_date", message: "Expected a date" },
      ]),
    );

    expect(failure.details).toBe("from: Expected a date · to: Expected a date");
  });

  it("ignores a details payload that is not a list of issues", () => {
    const failure = failureFromError(
      new ApiError("VALIDATION_FAILED", "x", 400, { unexpected: true }),
    );

    expect(failure.details).toBeUndefined();
  });
});
