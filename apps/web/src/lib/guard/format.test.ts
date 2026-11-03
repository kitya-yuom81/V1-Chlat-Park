import { describe, expect, it } from "vitest";

import { formatMoney, partOfDay, splitMinutes } from "./format";

describe("guard formatting", () => {
  it("greets by the site's clock, not UTC", () => {
    // 23:30 UTC is 06:30 the next morning in Phnom Penh.
    expect(partOfDay(new Date("2026-11-02T23:30:00Z"), "Asia/Phnom_Penh")).toBe("morning");
    expect(partOfDay(new Date("2026-11-03T07:00:00Z"), "Asia/Phnom_Penh")).toBe("afternoon");
    expect(partOfDay(new Date("2026-11-03T12:00:00Z"), "Asia/Phnom_Penh")).toBe("evening");
  });

  it("splits a duration into hours and minutes", () => {
    expect(splitMinutes(266)).toEqual({ hours: 4, minutes: 26 });
    expect(splitMinutes(5)).toEqual({ hours: 0, minutes: 5 });
    expect(splitMinutes(-3)).toEqual({ hours: 0, minutes: 0 });
  });

  it("shows riel without decimals", () => {
    expect(formatMoney(2000, "KHR")).toBe("2,000 KHR");
  });
});
