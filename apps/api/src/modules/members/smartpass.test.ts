import { createHmac } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { SmartPassService } from "./smartpass.service.js";

/**
 * The SmartPass signature (ADR-014 §3). The database checks (current version,
 * approved, rider active) run at every scan and are covered by the live
 * checks against the local stack.
 */

const SECRET = "unit-smartpass-secret-00000000000000000";
const ID = "8b4f6f0e-7c55-4a8a-9d6e-3f1b7d0c2a11";

beforeAll(() => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://chlat:chlat@localhost:5432/unused",
    JWT_ACCESS_SECRET: "unit-access-secret-not-a-real-secret-00000000",
    JWT_REFRESH_SECRET: "unit-refresh-secret-not-a-real-secret-0000000",
    PLATE_PEPPER: "unit-plate-pepper-0000000000",
    ENCRYPTION_KEY: "unit-encryption-key-000000000",
    SMARTPASS_SECRET: SECRET,
    CORS_ORIGINS: "http://localhost:3000",
  });
});

// Only `payload` and `verify` are used: no database, no audit.
const smartPasses = () => new SmartPassService(undefined as never, undefined as never);

describe("SmartPass payload", () => {
  it("is SP1.<id>.<version>.<32-char mac>, as the contract expects", () => {
    expect(smartPasses().payload(ID, 1)).toMatch(/^SP1\.[0-9a-f-]{36}\.1\.[A-Za-z0-9_-]{32}$/);
  });

  it("is the same every time it is asked for — it stays until Change QR", () => {
    expect(smartPasses().payload(ID, 3)).toBe(smartPasses().payload(ID, 3));
  });

  it("changes completely when the version changes", () => {
    const one = smartPasses().payload(ID, 1).split(".")[3];
    const two = smartPasses().payload(ID, 2).split(".")[3];
    expect(one).not.toBe(two);
  });

  it("is signed with SMARTPASS_SECRET (HMAC-SHA256)", () => {
    const expected = createHmac("sha256", SECRET)
      .update(`SP1.${ID}.1`)
      .digest("base64url")
      .slice(0, 32);
    expect(smartPasses().payload(ID, 1)).toBe(`SP1.${ID}.1.${expected}`);
  });
});

describe("SmartPass verify", () => {
  it("reads back what it signed", () => {
    const service = smartPasses();
    expect(service.verify(service.payload(ID, 7))).toEqual({ registrationId: ID, version: 7 });
  });

  it("ignores spaces a scanner adds around the text", () => {
    const service = smartPasses();
    expect(service.verify(`  ${service.payload(ID, 1)}\n`)).toEqual({
      registrationId: ID,
      version: 1,
    });
  });

  it("refuses a payload whose version was edited", () => {
    const [prefix, id, , mac] = smartPasses().payload(ID, 1).split(".");
    expect(smartPasses().verify(`${prefix}.${id}.2.${mac}`)).toBeNull();
  });

  it("refuses a payload whose id was edited", () => {
    const other = "8b4f6f0e-7c55-4a8a-9d6e-3f1b7d0c2a12";
    const mac = smartPasses().payload(ID, 1).split(".")[3];
    expect(smartPasses().verify(`SP1.${other}.1.${mac}`)).toBeNull();
  });

  it("refuses a payload signed with another secret", () => {
    const forged = createHmac("sha256", "someone-elses-secret-0000000000000000")
      .update(`SP1.${ID}.1`)
      .digest("base64url")
      .slice(0, 32);
    expect(smartPasses().verify(`SP1.${ID}.1.${forged}`)).toBeNull();
  });

  it("refuses anything that is not a SmartPass", () => {
    for (const text of [
      "",
      "SP1",
      `SP2.${ID}.1.${"a".repeat(32)}`,
      `SP1.not-a-uuid.1.${"a".repeat(32)}`,
      `SP1.${ID}.-1.${"a".repeat(32)}`,
      `SP1.${ID}.1.${"a".repeat(31)}`,
      "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA",
      "https://example.com/?q=SP1",
    ]) {
      expect(smartPasses().verify(text)).toBeNull();
    }
  });
});
