import { describe, expect, it } from "vitest";
import { ERROR_CODES } from "../schemas/common.js";
import {
  AddMotorcycleRequestSchema,
  ApproveRegistrationRequestSchema,
  RecoverGuestRequestSchema,
  RegisterMemberRequestSchema,
  RejectRegistrationRequestSchema,
} from "../schemas/rider.js";
import { ParkingSessionSchema } from "../schemas/parking.js";
import { PUBLIC_ROUTE_ALLOWLIST, ROUTES, routeKey } from "./index.js";

/**
 * The V1 rider-flow contract (ADR-014): the routes exist, are protected the
 * way the ADR says, and the request schemas refuse what they must refuse.
 */

const keys = new Set(ROUTES.map(routeKey));
const byKey = new Map(ROUTES.map((route) => [routeKey(route), route]));

describe("the V1 routes", () => {
  it("cover the member, guard, gate, guest and payment flows", () => {
    for (const key of [
      "POST /members/register",
      "POST /members/device-link",
      "GET /members/me/smartpass",
      "POST /members/me/smartpass/{registrationId}/change",
      "POST /members/me/sessions/{sessionId}/pay",
      "POST /members/me/sessions/{sessionId}/exit-pass",
      "GET /registrations",
      "POST /registrations/{registrationId}/approve",
      "POST /registrations/{registrationId}/reject",
      "POST /guard/device-links/{deviceLinkId}/approve",
      "POST /gate/entry/scan",
      "POST /gate/entry/guest/{sessionId}/confirm",
      "POST /gate/exit/scan",
      "POST /gate/exit/{sessionId}/approve",
      "POST /guest/entries",
      "POST /guest/recover",
      "POST /guest/pay",
      "POST /payments/test-bank/{paymentId}/confirm",
    ]) {
      expect(keys, `${key} is missing`).toContain(key);
    }
  });

  it("keeps every guard identity check behind site.riders.verify", () => {
    for (const route of ROUTES) {
      if (route.path.startsWith("/registrations") || route.path.startsWith("/guard/device-links")) {
        expect(route.permissions, routeKey(route)).toEqual(["site.riders.verify"]);
      }
    }
  });

  it("keeps everything under /members/me self-service (account.*)", () => {
    for (const route of ROUTES.filter((r) => r.path.startsWith("/members/me"))) {
      expect(route.public, routeKey(route)).not.toBe(true);
      expect(route.permissions.length, routeKey(route)).toBeGreaterThan(0);
      for (const permission of route.permissions) {
        expect(permission.startsWith("account."), routeKey(route)).toBe(true);
      }
    }
  });

  it("never makes a gate route public", () => {
    for (const route of ROUTES.filter((r) => r.path.startsWith("/gate"))) {
      expect(route.public, routeKey(route)).not.toBe(true);
      expect(route.permissions.length, routeKey(route)).toBeGreaterThan(0);
    }
  });

  it("puts every guest route on the public allowlist, each with a rate limit", () => {
    for (const route of ROUTES.filter((r) => r.path.startsWith("/guest"))) {
      expect(route.public, routeKey(route)).toBe(true);
      expect(PUBLIC_ROUTE_ALLOWLIST).toContain(routeKey(route));
      expect(route.rateLimitBucket, routeKey(route)).toBeDefined();
    }
  });

  it("never takes a guest credential in the URL", () => {
    for (const route of ROUTES.filter((r) => r.path.startsWith("/guest"))) {
      expect(route.method, routeKey(route)).toBe("post");
      expect(route.query, routeKey(route)).toBeUndefined();
    }
  });

  it("has a member-session route with the Day 6 session shape plus entryMethod", () => {
    expect(byKey.get("GET /members/me/sessions/{sessionId}")).toBeDefined();
    expect(ParkingSessionSchema.shape.entryMethod.options).toEqual([
      "SMARTPASS",
      "GUEST_QR",
      "GUARD_MANUAL",
    ]);
  });
});

describe("the guard error codes", () => {
  it("has one code per security state on the guard tablet", () => {
    for (const code of [
      "SCAN_QR_INVALID",
      "SCAN_QR_EXPIRED",
      "SCAN_ALREADY_CHECKED_IN",
      "SCAN_ALREADY_CHECKED_OUT",
      "SCAN_MOTORCYCLE_NOT_VERIFIED",
      "SCAN_UNPAID_FEE",
      "SCAN_MOTORCYCLE_MISMATCH",
      "SCAN_RIDER_NOT_AUTHORIZED",
      "SCAN_EXIT_PASS_LOST",
      "SERVICE_UNAVAILABLE",
    ]) {
      expect(ERROR_CODES).toContain(code);
    }
  });

  it("lists every code once", () => {
    expect(new Set(ERROR_CODES).size).toBe(ERROR_CODES.length);
  });
});

describe("the V1 request schemas", () => {
  const profile = {
    phone: "+85512345678",
    fullName: "Sokha Chann",
    institution: "American University of Phnom Penh",
  };
  const motorcycle = { plateId: "1AB-2345", brand: "Honda", model: "Beat", colour: "Black" };

  it("registers with a new motorcycle, or by sharing a plate", () => {
    expect(RegisterMemberRequestSchema.safeParse({ ...profile, motorcycle }).success).toBe(true);
    expect(
      RegisterMemberRequestSchema.safeParse({ ...profile, sharePlateId: "1AB-2345" }).success,
    ).toBe(true);
  });

  it("refuses both a new motorcycle and a shared plate, or neither", () => {
    expect(
      RegisterMemberRequestSchema.safeParse({ ...profile, motorcycle, sharePlateId: "1AB-2345" })
        .success,
    ).toBe(false);
    expect(RegisterMemberRequestSchema.safeParse(profile).success).toBe(false);
    expect(AddMotorcycleRequestSchema.safeParse({}).success).toBe(false);
  });

  it("asks for no password and no PIN", () => {
    const shape = Object.keys(RegisterMemberRequestSchema.shape);
    expect(shape).not.toContain("password");
    expect(shape).not.toContain("pin");
  });

  it("refuses a phone number that is not E.164", () => {
    expect(
      RegisterMemberRequestSchema.safeParse({ ...profile, phone: "012345678", motorcycle }).success,
    ).toBe(false);
  });

  it("approves only with every checklist item ticked", () => {
    const siteId = "4f6b7a6e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
    const checklist = { riderMatchesPhoto: true, motorcycleMatchesPhoto: true, plateMatches: true };
    expect(ApproveRegistrationRequestSchema.safeParse({ siteId, checklist }).success).toBe(true);
    expect(
      ApproveRegistrationRequestSchema.safeParse({
        siteId,
        checklist: { ...checklist, plateMatches: false },
      }).success,
    ).toBe(false);
  });

  it("rejects only with a reason", () => {
    const siteId = "4f6b7a6e-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
    expect(RejectRegistrationRequestSchema.safeParse({ siteId, reason: "  " }).success).toBe(false);
    expect(
      RejectRegistrationRequestSchema.safeParse({ siteId, reason: "Photo does not match" }).success,
    ).toBe(true);
  });

  it("reads a recovery code the way people type it", () => {
    const base = { siteCode: "aupp-main-gate", plateId: "1AB-2345" };
    expect(
      RecoverGuestRequestSchema.parse({ ...base, recoveryCode: " 7k3m-9qx4 " }).recoveryCode,
    ).toBe("7K3M-9QX4");
    // I, O, 0 and 1 are never used, so they cannot be confused.
    expect(
      RecoverGuestRequestSchema.safeParse({ ...base, recoveryCode: "7K3M-9QO4" }).success,
    ).toBe(false);
  });
});
