import { describe, expect, it } from "vitest";

import { formatMoney, formatPercent, periodFromDates } from "./format";

describe("admin formatting", () => {
  it("shows KHR with no decimals and USD with two", () => {
    expect(formatMoney(2000, "KHR")).toBe("2,000 KHR");
    expect(formatMoney(150, "USD")).toBe("1.50 USD");
  });

  it("shows a ratio as a percentage", () => {
    expect(formatPercent(0.2542)).toBe("25.4%");
    expect(formatPercent(0)).toBe("0%");
  });

  it("turns two Phnom Penh dates into the API's period, `to` exclusive", () => {
    expect(periodFromDates("2026-11-01", "2026-11-02")).toEqual({
      from: "2026-10-31T17:00:00.000Z",
      to: "2026-11-02T17:00:00.000Z",
    });
  });

  it("leaves out a date that is missing or not a date", () => {
    expect(periodFromDates(undefined, "nonsense")).toEqual({});
  });
});
