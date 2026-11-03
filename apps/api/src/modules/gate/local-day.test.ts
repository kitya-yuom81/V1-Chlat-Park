import { describe, expect, it } from "vitest";

import { localDate, startOfLocalDay } from "./local-day.js";

describe("startOfLocalDay", () => {
  it("starts the Phnom Penh day at 17:00 UTC the day before", () => {
    const now = new Date("2026-11-03T05:30:00Z"); // 12:30 in Phnom Penh
    expect(startOfLocalDay(now, "Asia/Phnom_Penh")).toEqual({
      date: "2026-11-03",
      start: new Date("2026-11-02T17:00:00Z"),
    });
  });

  it("counts 06:30 in Phnom Penh as today, not yesterday in UTC", () => {
    const now = new Date("2026-11-02T23:30:00Z"); // 06:30 on 3 Nov in Phnom Penh
    expect(localDate(now, "Asia/Phnom_Penh")).toBe("2026-11-03");
    expect(startOfLocalDay(now, "Asia/Phnom_Penh").start).toEqual(new Date("2026-11-02T17:00:00Z"));
  });

  it("works for UTC itself", () => {
    expect(startOfLocalDay(new Date("2026-11-03T00:00:00Z"), "UTC")).toEqual({
      date: "2026-11-03",
      start: new Date("2026-11-03T00:00:00Z"),
    });
  });
});
