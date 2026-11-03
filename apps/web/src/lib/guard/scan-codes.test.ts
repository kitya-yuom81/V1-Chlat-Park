import { describe, expect, it } from "vitest";

import en from "../../messages/en.json";
import { ERROR_KEYS, errorKey, isOpaqueToken, needsSupervisor } from "./scan-codes";

describe("errorKey", () => {
  it("maps every tablet security state to its own message", () => {
    expect(errorKey("SCAN_QR_INVALID")).toBe("qrInvalid");
    expect(errorKey("SCAN_QR_EXPIRED")).toBe("qrExpired");
    expect(errorKey("SCAN_ALREADY_CHECKED_IN")).toBe("alreadyCheckedIn");
    expect(errorKey("SCAN_ALREADY_CHECKED_OUT")).toBe("alreadyCheckedOut");
    expect(errorKey("SCAN_MOTORCYCLE_NOT_VERIFIED")).toBe("notVerified");
    expect(errorKey("SCAN_UNPAID_FEE")).toBe("unpaid");
    expect(errorKey("SCAN_MOTORCYCLE_MISMATCH")).toBe("mismatch");
    expect(errorKey("SCAN_RIDER_NOT_AUTHORIZED")).toBe("notAuthorized");
    expect(errorKey("SCAN_EXIT_PASS_LOST")).toBe("passLost");
    expect(errorKey("SERVICE_UNAVAILABLE")).toBe("network");
  });

  it("never shows a raw code: an unknown code is the general message", () => {
    expect(errorKey("SOMETHING_NEW")).toBe("unknown");
  });

  it("has a title and advice in the catalogue for every key", () => {
    const errors = (
      en as unknown as { guard: { errors: Record<string, { title: string; body: string }> } }
    ).guard.errors;
    for (const key of ERROR_KEYS) {
      expect(errors[key]?.title, key).toBeTruthy();
      expect(errors[key]?.body, key).toBeTruthy();
    }
  });
});

describe("needsSupervisor", () => {
  it("stops the guard when the motorcycle may leave with the wrong person", () => {
    expect(needsSupervisor("mismatch")).toBe(true);
    expect(needsSupervisor("passLost")).toBe(true);
    expect(needsSupervisor("qrExpired")).toBe(false);
  });
});

describe("isOpaqueToken", () => {
  it("accepts a 43-character base64url token only", () => {
    expect(isOpaqueToken("a".repeat(43))).toBe(true);
    expect(isOpaqueToken("SP1.3f6d5b1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f.1.abc")).toBe(false);
    expect(isOpaqueToken("a".repeat(42))).toBe(false);
  });
});
