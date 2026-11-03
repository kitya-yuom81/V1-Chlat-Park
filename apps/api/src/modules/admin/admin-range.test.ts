import { describe, expect, it } from "vitest";

import { MAX_RANGE_DAYS, ratio, resolveRange } from "./admin-range.js";

const DAY = 24 * 60 * 60 * 1000;
const NOW = new Date("2026-11-02T12:00:00.000Z");

describe("resolveRange (ADMIN-014)", () => {
  it("defaults to the given number of days before now", () => {
    expect(resolveRange({}, 30, NOW)).toEqual({
      from: new Date(NOW.getTime() - 30 * DAY),
      to: NOW,
    });
  });

  it("counts back from a given `to`", () => {
    const to = new Date("2026-10-01T00:00:00.000Z");
    expect(resolveRange({ to }, 7, NOW).from).toEqual(new Date(to.getTime() - 7 * DAY));
  });

  it("accepts exactly 366 days", () => {
    const from = new Date(NOW.getTime() - MAX_RANGE_DAYS * DAY);
    expect(resolveRange({ from, to: NOW }, 30, NOW)).toEqual({ from, to: NOW });
  });

  it("refuses 366 days and one millisecond", () => {
    const from = new Date(NOW.getTime() - MAX_RANGE_DAYS * DAY - 1);
    expect(() => resolveRange({ from, to: NOW }, 30, NOW)).toThrow(
      expect.objectContaining({ code: "VALIDATION_FAILED" }),
    );
  });

  it("refuses a reversed or empty period", () => {
    expect(() => resolveRange({ from: NOW, to: NOW }, 30, NOW)).toThrow();
    expect(() => resolveRange({ from: NOW, to: new Date(NOW.getTime() - 1) }, 30, NOW)).toThrow();
  });
});

describe("ratio", () => {
  it("is 0 with nothing to divide by", () => {
    expect(ratio(5, 0)).toBe(0);
  });

  it("rounds to four places", () => {
    expect(ratio(1, 3)).toBe(0.3333);
  });

  it("never goes above 1", () => {
    expect(ratio(12, 10)).toBe(1);
  });
});
