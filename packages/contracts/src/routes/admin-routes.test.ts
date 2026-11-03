import { describe, expect, it } from "vitest";

import { AdminRangeQuerySchema } from "../schemas/admin.js";
import { PUBLIC_ROUTE_ALLOWLIST, ROUTES, routeKey } from "./index.js";

const ADMIN_ROUTES = ROUTES.filter((route) => route.path.startsWith("/admin/"));

describe("admin console routes", () => {
  it("has the five read endpoints of the admin contract", () => {
    expect(ADMIN_ROUTES.map(routeKey).sort()).toEqual([
      "GET /admin/adoption",
      "GET /admin/audit",
      "GET /admin/owners",
      "GET /admin/revenue",
      "GET /admin/sites",
    ]);
  });

  it("asks for a platform permission on every one, and none is public", () => {
    for (const route of ADMIN_ROUTES) {
      expect(route.public, routeKey(route)).not.toBe(true);
      expect(PUBLIC_ROUTE_ALLOWLIST).not.toContain(routeKey(route));
      expect(route.permissions.length, routeKey(route)).toBeGreaterThan(0);
      for (const permission of route.permissions) {
        expect(permission, routeKey(route)).toMatch(/^platform\./);
      }
    }
  });

  it("reads one siteId or several", () => {
    const one = "8b4f6f0e-7c55-4a8a-9d6e-3f1b7d0c2a11";
    const two = "8b4f6f0e-7c55-4a8a-9d6e-3f1b7d0c2a12";
    expect(AdminRangeQuerySchema.parse({ siteId: one }).siteId).toEqual([one]);
    expect(AdminRangeQuerySchema.parse({ siteId: [one, two] }).siteId).toEqual([one, two]);
    expect(AdminRangeQuerySchema.safeParse({ siteId: "not-a-uuid" }).success).toBe(false);
  });
});
