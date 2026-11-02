import { describe, expect, it } from "vitest";

import {
  MAX_RANGE_DAYS,
  defaultRange,
  formatMoney,
  formatPercent,
  parseDateInput,
  resolveDateRange,
} from "./format";

/**
 * The console's date and money helpers.
 *
 * The range rule is ADMIN-014: every platform-wide query carries a bounded
 * range, and the console refuses to produce one longer than 366 days even
 * though the API is the authority.
 */

const NOW = new Date("2026-11-02T12:00:00.000Z");

describe("parseDateInput", () => {
  it("parses a real calendar day as UTC midnight", () => {
    expect(parseDateInput("2026-11-02")?.toISOString()).toBe("2026-11-02T00:00:00.000Z");
  });

  it("rejects a day that rolls over", () => {
    expect(parseDateInput("2026-02-30")).toBeNull();
  });

  it("rejects a malformed value", () => {
    expect(parseDateInput("2026-1-2")).toBeNull();
    expect(parseDateInput("")).toBeNull();
    expect(parseDateInput(undefined)).toBeNull();
  });
});

describe("resolveDateRange", () => {
  it("converts the inclusive picker range to an inclusive/exclusive API range", () => {
    const result = resolveDateRange("2026-10-01", "2026-10-03", NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(result.range.from).toBe("2026-10-01T00:00:00.000Z");
    expect(result.range.to).toBe("2026-10-04T00:00:00.000Z");
    expect(result.range.days).toBe(3);
  });

  it("allows exactly the maximum range", () => {
    const result = resolveDateRange("2025-11-02", "2026-11-02", NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.range.days).toBe(MAX_RANGE_DAYS);
  });

  it("rejects one day more than the maximum", () => {
    expect(resolveDateRange("2025-11-01", "2026-11-02", NOW)).toEqual({
      ok: false,
      error: "tooLong",
    });
  });

  it("rejects a reversed range", () => {
    expect(resolveDateRange("2026-10-05", "2026-10-01", NOW)).toEqual({
      ok: false,
      error: "invalidRange",
    });
  });

  it("rejects a range that reaches into the future", () => {
    expect(resolveDateRange("2026-10-01", "2026-11-03", NOW)).toEqual({
      ok: false,
      error: "invalidRange",
    });
  });

  it("accepts a single day", () => {
    const result = resolveDateRange("2026-11-02", "2026-11-02", NOW);

    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.range.days).toBe(1);
    expect(result.range.to).toBe("2026-11-03T00:00:00.000Z");
  });
});

describe("defaultRange", () => {
  it("returns the last 30 days, inclusive of today", () => {
    expect(defaultRange(NOW)).toEqual({ from: "2026-10-04", to: "2026-11-02" });
  });

  it("supports the audit viewer's seven-day default", () => {
    expect(defaultRange(NOW, 7)).toEqual({ from: "2026-10-27", to: "2026-11-02" });
  });
});

describe("formatMoney", () => {
  it("formats integer minor units in the figure's own currency", () => {
    // 128_450 minor units is 1,284.50 — never a float in the API, only here.
    expect(formatMoney(128_450, "USD", "en")).toContain("1,284.50");
  });

  it("does not blank the panel on an unexpected currency code", () => {
    expect(formatMoney(100, "NOT-A-CODE", "en")).toContain("NOT-A-CODE");
  });
});

describe("formatPercent", () => {
  it("formats a ratio as a percentage", () => {
    expect(formatPercent(0.0313, "en")).toBe("3.1%");
    expect(formatPercent(0.9, "en")).toBe("90%");
  });

  it("treats a non-finite ratio as zero rather than rendering NaN", () => {
    expect(formatPercent(Number.NaN, "en")).toBe("0%");
  });
});
