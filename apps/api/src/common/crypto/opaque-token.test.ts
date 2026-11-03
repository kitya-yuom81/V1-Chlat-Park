import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import { hashOpaqueToken, newOpaqueToken } from "./opaque-token.js";

describe("opaque tokens (CLAIM-001, CLAIM-002)", () => {
  it("is 43 URL-safe characters — 256 bits, base64url, no padding", () => {
    const token = newOpaqueToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(token, "base64url")).toHaveLength(32);
  });

  it("never repeats", () => {
    const tokens = new Set(Array.from({ length: 1000 }, () => newOpaqueToken()));
    expect(tokens.size).toBe(1000);
  });

  it("stores the SHA-256 hex of the token, never the token", () => {
    const token = newOpaqueToken();
    const hash = hashOpaqueToken(token);

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(createHash("sha256").update(token).digest("hex"));
    expect(hash).not.toContain(token);
  });
});
