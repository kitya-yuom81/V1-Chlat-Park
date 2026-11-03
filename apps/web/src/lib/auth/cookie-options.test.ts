import { describe, expect, it } from "vitest";

import { safeNextPath } from "./cookie-options";

describe("safeNextPath (no open redirect after sign-in)", () => {
  it("keeps a path on this site under a locale", () => {
    expect(safeNextPath("/en/admin/revenue?from=2026-11-01", "en")).toBe(
      "/en/admin/revenue?from=2026-11-01",
    );
    expect(safeNextPath("/km/admin", "km")).toBe("/km/admin");
  });

  it("refuses another site, a URL, or anything odd", () => {
    for (const value of [
      "https://evil.example/",
      "//evil.example",
      "/\\evil.example",
      "javascript:alert(1)",
      "/fr/admin",
      "admin",
      42,
      null,
    ]) {
      expect(safeNextPath(value, "en")).toBe("/en/admin");
    }
  });
});
