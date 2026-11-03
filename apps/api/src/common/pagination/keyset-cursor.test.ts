import { describe, expect, it } from "vitest";

import { decodeKeysetCursor, encodeKeysetCursor } from "./keyset-cursor.js";

describe("keyset cursor", () => {
  const position = {
    createdAt: new Date("2026-11-02T03:04:05.678Z"),
    id: "8b4f6f0e-7c55-4a8a-9d6e-3f1b7d0c2a11",
  };

  it("round-trips a position", () => {
    expect(decodeKeysetCursor(encodeKeysetCursor(position))).toEqual(position);
  });

  it("is URL-safe", () => {
    expect(encodeKeysetCursor(position)).toMatch(/^[A-Za-z0-9_-]+$/);
  });

  it("refuses a tampered cursor with a 400, not a database error", () => {
    for (const cursor of [
      "nonsense",
      Buffer.from("2026-11-02T00:00:00.000Z|not-a-uuid").toString("base64url"),
      Buffer.from(`not-a-date|${position.id}`).toString("base64url"),
      Buffer.from(`2026-11-02T00:00:00.000Z|${position.id}' OR 1=1`).toString("base64url"),
    ]) {
      expect(() => decodeKeysetCursor(cursor)).toThrow(
        expect.objectContaining({ code: "VALIDATION_FAILED" }),
      );
    }
  });
});
