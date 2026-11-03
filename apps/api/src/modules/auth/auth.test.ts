import { beforeAll, describe, expect, it } from "vitest";

import { csrfTokenFor, parseCookies } from "../../common/auth/cookies.js";
import { redactEmail } from "./auth.service.js";
import { LoginRateLimiter } from "./login-rate-limiter.js";
import { PasswordService } from "./password.service.js";
import { durationToSeconds, hashToken } from "./token.service.js";

/**
 * Unit tests for the auth building blocks — the parts that need no database.
 *
 * The full flows (login → refresh → replay → logout, suspension, CSRF) need a
 * real database and are run against the local stack; see
 * `specs/features/authentication/design.md` §8.
 */

// The limiter and the CSRF token read the validated environment. These are
// test-only placeholders, set before the first `getEnv()` call caches them.
beforeAll(() => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://chlat:chlat@localhost:5432/unused",
    JWT_ACCESS_SECRET: "unit-access-secret-not-a-real-secret-00000000",
    JWT_REFRESH_SECRET: "unit-refresh-secret-not-a-real-secret-0000000",
    PLATE_PEPPER: "unit-plate-pepper-0000000000",
    ENCRYPTION_KEY: "unit-encryption-key-000000000",
    SMARTPASS_SECRET: "unit-smartpass-secret-00000000000000000",
    CORS_ORIGINS: "http://localhost:3000",
    RATE_LIMIT_LOGIN_TTL_MS: "900000",
    RATE_LIMIT_LOGIN_LIMIT: "10",
  });
});

describe("PasswordService (AUTH-002, AUTH-003)", () => {
  const passwords = new PasswordService();

  it("hashes with Argon2id, the OWASP parameters, and a salt in the hash", async () => {
    const hash = await passwords.hash("CorrectHorse2026");

    expect(hash.startsWith("$argon2id$")).toBe(true);
    expect(hash).toContain("m=19456,t=2,p=1");
    expect(hash).not.toContain("CorrectHorse2026");
  });

  it("verifies the right password and rejects a wrong one", async () => {
    const hash = await passwords.hash("CorrectHorse2026");

    await expect(passwords.verify(hash, "CorrectHorse2026")).resolves.toBe(true);
    await expect(passwords.verify(hash, "WrongHorse2026")).resolves.toBe(false);
  });

  it("gives two hashes of the same password different salts", async () => {
    const [a, b] = await Promise.all([
      passwords.hash("Same2026Pass"),
      passwords.hash("Same2026Pass"),
    ]);
    expect(a).not.toBe(b);
  });

  it("treats a malformed hash as 'no match', not as an error", async () => {
    await expect(passwords.verify("not-a-hash", "anything")).resolves.toBe(false);
  });

  it("always answers 'no match' from the dummy verify", async () => {
    await expect(passwords.verifyDummy("anything")).resolves.toBe(false);
  });
});

describe("LoginRateLimiter (AUTH-008)", () => {
  it("allows 5 attempts per email, then answers with a wait", () => {
    const limiter = new LoginRateLimiter();
    const now = 1_000_000;

    for (let i = 0; i < 5; i += 1) {
      expect(limiter.hit(`10.0.0.${i}`, "a@example.com", now)).toBe(0);
    }

    expect(limiter.hit("10.0.0.99", "a@example.com", now)).toBe(900);
  });

  it("allows 10 attempts per IP across different emails, then blocks", () => {
    const limiter = new LoginRateLimiter();
    const now = 1_000_000;

    for (let i = 0; i < 10; i += 1) {
      expect(limiter.hit("10.0.0.1", `user${i}@example.com`, now)).toBe(0);
    }

    expect(limiter.hit("10.0.0.1", "another@example.com", now)).toBeGreaterThan(0);
  });

  it("forgets attempts once the 15-minute window has passed", () => {
    const limiter = new LoginRateLimiter();
    const now = 1_000_000;

    for (let i = 0; i < 5; i += 1) limiter.hit("10.0.0.1", "a@example.com", now);

    expect(limiter.hit("10.0.0.1", "a@example.com", now + 900_000)).toBe(0);
  });

  it("clears the email counter after a successful sign-in", () => {
    const limiter = new LoginRateLimiter();
    const now = 1_000_000;

    for (let i = 0; i < 5; i += 1) limiter.hit(`10.0.0.${i}`, "a@example.com", now);
    limiter.clearEmail("a@example.com");

    expect(limiter.hit("10.0.0.50", "a@example.com", now)).toBe(0);
  });
});

describe("token helpers", () => {
  it("converts durations to seconds", () => {
    expect(durationToSeconds("15m")).toBe(900);
    expect(durationToSeconds("12h")).toBe(43_200);
    expect(durationToSeconds("7d")).toBe(604_800);
  });

  it("stores a refresh token as a 64-character SHA-256 hex digest", () => {
    const digest = hashToken("some-refresh-token");

    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken("some-refresh-token")).toBe(digest);
  });
});

describe("cookies and CSRF (AUTH-013)", () => {
  it("parses a Cookie header and keeps the first value of a repeated name", () => {
    expect(parseCookies("chlat_at=abc; chlat_csrf=x%3Dy; chlat_at=other")).toEqual({
      chlat_at: "abc",
      chlat_csrf: "x=y",
    });
    expect(parseCookies(undefined)).toEqual({});
  });

  it("binds the CSRF token to the session", () => {
    const a = csrfTokenFor("11111111-1111-4111-8111-111111111111");

    expect(csrfTokenFor("11111111-1111-4111-8111-111111111111")).toBe(a);
    expect(csrfTokenFor("22222222-2222-4222-8222-222222222222")).not.toBe(a);
  });
});

describe("redactEmail", () => {
  it("keeps the first letter and the domain only", () => {
    expect(redactEmail("guard@chlatpark.local")).toBe("g***@chlatpark.local");
    expect(redactEmail("broken")).toBe("***");
  });
});
