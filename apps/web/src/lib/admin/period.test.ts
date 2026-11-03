import { describe, expect, it } from "vitest";

import { MAX_PERIOD_DAYS, periodProblem } from "./period";

describe("periodProblem", () => {
  it("accepts no dates, one date, or a valid pair", () => {
    expect(periodProblem()).toBeNull();
    expect(periodProblem("", "")).toBeNull();
    expect(periodProblem("2026-11-01")).toBeNull();
    expect(periodProblem(undefined, "2026-11-01")).toBeNull();
    expect(periodProblem("2026-11-01", "2026-11-01")).toBeNull();
    expect(periodProblem("2026-10-01", "2026-10-31")).toBeNull();
  });

  it("rejects text that is not a calendar day", () => {
    expect(periodProblem("yesterday")).toBe("badDate");
    expect(periodProblem("2026-1-5")).toBe("badDate");
    expect(periodProblem("2026-02-30", "2026-03-01")).toBe("badDate");
    expect(periodProblem("2026-11-01", "2026-13-01")).toBe("badDate");
  });

  it("rejects an end before the start", () => {
    expect(periodProblem("2026-11-02", "2026-11-01")).toBe("reversed");
  });

  it("allows exactly 366 days and rejects 367", () => {
    // 2027-01-01 → 2028-01-01 is 366 days counting both ends (2027 is not a leap year).
    expect(MAX_PERIOD_DAYS).toBe(366);
    expect(periodProblem("2027-01-01", "2028-01-01")).toBeNull();
    expect(periodProblem("2027-01-01", "2028-01-02")).toBe("tooLong");
  });
});
