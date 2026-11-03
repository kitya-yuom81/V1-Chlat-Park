import { describe, expect, it } from "vitest";

import {
  calculateFee,
  durationMinutes,
  feeForMinutes,
  formatAmount,
  priceSummary,
  readPricingConfig,
} from "./fee-calculator.js";

describe("feeForMinutes — HOURLY, the ADR-012 §11.1 worked example", () => {
  const hourly = readPricingConfig({
    ruleType: "HOURLY",
    rateMinor: 100,
    perMinutes: 60,
    graceMinutes: 10,
    maxAmountMinor: 2000,
    currency: "USD",
  });

  it.each([
    [5, 0],
    [10, 0],
    [11, 100],
    [70, 100],
    [71, 200],
    [1500, 2000],
  ])("a stay of %i minutes costs %i", (minutes, fee) => {
    expect(feeForMinutes(hourly, minutes)).toBe(fee);
  });

  it("has no cap when maxAmountMinor is null", () => {
    const uncapped = readPricingConfig({ ruleType: "HOURLY", rateMinor: 100, currency: "USD" });
    expect(feeForMinutes(uncapped, 1500)).toBe(2500);
  });
});

describe("feeForMinutes — FLAT and TIERED", () => {
  it("charges the flat amount for any stay (the AUPP sites)", () => {
    const flat = readPricingConfig({ ruleType: "FLAT", amountMinor: 2000, currency: "KHR" });
    expect(feeForMinutes(flat, 0)).toBe(2000);
    expect(feeForMinutes(flat, 600)).toBe(2000);
  });

  it("picks one band, never a sum", () => {
    const tiered = readPricingConfig({
      ruleType: "TIERED",
      currency: "KHR",
      tiers: [
        { upToMinutes: null, amountMinor: 5000 },
        { upToMinutes: 60, amountMinor: 1000 },
        { upToMinutes: 180, amountMinor: 2000 },
      ],
    });
    expect(feeForMinutes(tiered, 30)).toBe(1000);
    expect(feeForMinutes(tiered, 60)).toBe(1000);
    expect(feeForMinutes(tiered, 61)).toBe(2000);
    expect(feeForMinutes(tiered, 600)).toBe(5000);
  });

  it("uses the longest band when no catch-all band exists", () => {
    const tiered = readPricingConfig({
      ruleType: "TIERED",
      currency: "KHR",
      tiers: [{ upToMinutes: 60, amountMinor: 1000 }],
    });
    expect(feeForMinutes(tiered, 600)).toBe(1000);
  });
});

describe("durationMinutes and calculateFee", () => {
  const entry = new Date("2026-11-02T08:00:00.000Z");

  it("rounds down to whole minutes, in the rider's favour", () => {
    expect(durationMinutes(entry, new Date("2026-11-02T08:10:59.999Z"))).toBe(10);
  });

  it("is never negative (a clock a little behind)", () => {
    expect(durationMinutes(entry, new Date("2026-11-02T07:59:00.000Z"))).toBe(0);
  });

  it("returns the amount, the policy currency and the minutes", () => {
    const flat = readPricingConfig({ ruleType: "FLAT", amountMinor: 1000, currency: "KHR" });
    expect(calculateFee(flat, entry, new Date("2026-11-02T09:30:00.000Z"))).toEqual({
      amountMinor: 1000,
      currency: "KHR",
      durationMinutes: 90,
    });
  });
});

describe("formatAmount and priceSummary", () => {
  it("shows KHR with no decimals and USD with two", () => {
    expect(formatAmount(2000, "KHR")).toBe("2,000 KHR");
    expect(formatAmount(150, "USD")).toBe("1.50 USD");
  });

  it("describes each kind of policy in one line", () => {
    expect(
      priceSummary(readPricingConfig({ ruleType: "FLAT", amountMinor: 1500, currency: "KHR" })),
    ).toBe("1,500 KHR per visit");
    expect(
      priceSummary(
        readPricingConfig({
          ruleType: "HOURLY",
          rateMinor: 100,
          graceMinutes: 10,
          maxAmountMinor: 2000,
          currency: "USD",
        }),
      ),
    ).toBe("1.00 USD per hour, first 10 min free, max 20.00 USD");
    expect(
      priceSummary(
        readPricingConfig({
          ruleType: "TIERED",
          currency: "KHR",
          tiers: [
            { upToMinutes: 60, amountMinor: 1000 },
            { upToMinutes: null, amountMinor: 3000 },
          ],
        }),
      ),
    ).toBe("From 1,000 KHR");
  });

  it("refuses a stored configuration that is not valid", () => {
    expect(() =>
      readPricingConfig({ ruleType: "FLAT", amountMinor: -1, currency: "KHR" }),
    ).toThrow();
  });
});
