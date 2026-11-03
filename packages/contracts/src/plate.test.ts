import { describe, expect, it } from "vitest";

import { InvalidPlateError, isSamePlate, normalizePlate, normalizePlateOrNull } from "./plate.js";

describe("normalizePlate (ADR-007)", () => {
  it("follows the worked example: trim, uppercase, strip the hyphen", () => {
    expect(normalizePlate("  ab-123  ")).toBe("AB123");
  });

  it("treats every common way of typing one plate as the same plate", () => {
    const typed = ["1AB-2345", "1ab 2345", "1AB2345", " 1ab-2345 ", "1AB - 2345", "1aB\t2345"];
    expect(new Set(typed.map(normalizePlate))).toEqual(new Set(["1AB2345"]));
  });

  it("keeps Khmer script verbatim and never transliterates it", () => {
    expect(normalizePlate("សិទ 123")).toBe("សិទ123");
    expect(normalizePlate("ភ្នំពេញ 1AB-2345")).toBe("ភ្នំពេញ1AB2345");
  });

  it("strips no-break spaces and typographic dashes a phone keyboard may insert", () => {
    expect(normalizePlate("1AB\u00A02345")).toBe("1AB2345");
    expect(normalizePlate("1AB\u20132345")).toBe("1AB2345");
  });

  it("does not merge plates that differ by a real character", () => {
    expect(normalizePlate("1AB-2345")).not.toBe(normalizePlate("1AB-2346"));
    expect(normalizePlate("1AB-2345")).not.toBe(normalizePlate("1AC-2345"));
  });

  it("keeps other characters, such as a dot, verbatim", () => {
    expect(normalizePlate("1AB.2345")).toBe("1AB.2345");
  });

  it("uses a locale-independent uppercase (no Turkish dotted-I surprise)", () => {
    expect(normalizePlate("i-1")).toBe("I1");
  });

  it("rejects a plate that is only spaces and hyphens", () => {
    expect(() => normalizePlate("---")).toThrow(InvalidPlateError);
    expect(() => normalizePlate("   ")).toThrow(InvalidPlateError);
    expect(normalizePlateOrNull(" - - ")).toBeNull();
  });

  it("compares two typed plates through the same normalizer", () => {
    expect(isSamePlate("1ab 2345", "1AB-2345")).toBe(true);
    expect(isSamePlate("1AB-2345", "1AB-2346")).toBe(false);
    expect(isSamePlate("---", "---")).toBe(false);
  });
});
