import { describe, expect, it } from "vitest";

import {
  DEFAULT_PROVINCE,
  formatPlateNumber,
  PROVINCES,
  provinceName,
  ProvinceSchema,
} from "./province.js";

describe("provinces", () => {
  it("lists Phnom Penh and the 24 provinces, Phnom Penh first", () => {
    expect(PROVINCES).toHaveLength(25);
    expect(PROVINCES[0].code).toBe(DEFAULT_PROVINCE);
    expect(new Set(PROVINCES.map((p) => p.code)).size).toBe(25);
  });

  it("names a province in English or Khmer", () => {
    expect(provinceName("SRP", "en")).toBe("Siem Reap");
    expect(provinceName("SRP", "km")).toBe("សៀមរាប");
    expect(provinceName("??", "en")).toBe("??");
  });

  it("accepts only known codes", () => {
    expect(ProvinceSchema.safeParse("PP").success).toBe(true);
    expect(ProvinceSchema.safeParse("XX").success).toBe(false);
  });
});

describe("formatPlateNumber", () => {
  it("puts the dash before the last four digits", () => {
    expect(formatPlateNumber("1jy4371")).toBe("1JY-4371");
    expect(formatPlateNumber(" 1ab 2345 ")).toBe("1AB-2345");
    expect(formatPlateNumber("1AB-2345")).toBe("1AB-2345");
  });

  it("leaves other shapes alone", () => {
    expect(formatPlateNumber("12345")).toBe("12345");
    expect(formatPlateNumber("AB")).toBe("AB");
  });
});
