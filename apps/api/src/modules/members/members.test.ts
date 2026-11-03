import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, beforeAll, describe, expect, it } from "vitest";

import {
  PUBLIC_RATE_LIMITS,
  PublicRateLimiter,
} from "../../common/rate-limit/public-rate-limiter.js";
import { loginIdentifier, redactGuardId } from "../auth/auth.service.js";
import { MEMBER_IDLE_MS, TokenService } from "../auth/token.service.js";
import { toMemberProfile } from "./member.mapper.js";
import { imageExtension, MAX_PHOTO_BYTES, PhotoStorageService } from "./photo-storage.service.js";

/**
 * Unit tests for the Day 9 building blocks that need no database: Guard ID
 * sign-in, the member's sliding session, the public rate limits, photo
 * checks and the member mapper.
 *
 * The full flows (register → dashboard, new phone → guard approval → poll)
 * need a real database and are checked against the running local stack.
 */

let uploadDir = "";

beforeAll(async () => {
  uploadDir = await mkdtemp(join(tmpdir(), "chlat-uploads-"));
  Object.assign(process.env, {
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://chlat:chlat@localhost:5432/unused",
    JWT_ACCESS_SECRET: "unit-access-secret-not-a-real-secret-00000000",
    JWT_REFRESH_SECRET: "unit-refresh-secret-not-a-real-secret-0000000",
    PLATE_PEPPER: "unit-plate-pepper-0000000000",
    ENCRYPTION_KEY: "unit-encryption-key-000000000",
    SMARTPASS_SECRET: "unit-smartpass-secret-00000000000000000",
    CORS_ORIGINS: "http://localhost:3000",
    UPLOAD_DIR: uploadDir,
  });
});

afterAll(async () => {
  await rm(uploadDir, { recursive: true, force: true });
});

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

describe("Guard ID sign-in (ADR-014 §1)", () => {
  it("names the account by Guard ID when one is sent", () => {
    expect(loginIdentifier({ guardId: "GRD-0194", password: "x".repeat(8) })).toEqual({
      kind: "guardId",
      value: "GRD-0194",
    });
  });

  it("names the account by a lower-cased email otherwise", () => {
    expect(loginIdentifier({ email: "Guard@ChlatPark.local", password: "x".repeat(8) })).toEqual({
      kind: "email",
      value: "guard@chlatpark.local",
    });
  });

  it("keeps only a hint of a Guard ID in the audit trail", () => {
    expect(redactGuardId("GRD-0194")).toBe("GRD-01**");
    expect(redactGuardId("GRD-0194")).not.toContain("94");
  });
});

describe("The member's sliding session (ADR-014 §1)", () => {
  // Only `sessionExpiry` and `refreshedExpiry` are used: no database, no JWT.
  const tokens = new TokenService(undefined as never, undefined as never);
  const now = new Date("2026-11-02T00:00:00.000Z");

  it("gives a member 30 days from now", () => {
    expect(tokens.sessionExpiry("user", now).getTime()).toBe(now.getTime() + MEMBER_IDLE_MS);
  });

  it("moves a member's end forward on every refresh", () => {
    const oldEnd = new Date(now.getTime() + 1000);
    expect(tokens.refreshedExpiry("user", oldEnd, now).getTime()).toBe(
      now.getTime() + MEMBER_IDLE_MS,
    );
  });

  it("keeps a guard's original end on refresh", () => {
    const oldEnd = new Date(now.getTime() + 1000);
    expect(tokens.refreshedExpiry("guard", oldEnd, now)).toBe(oldEnd);
  });
});

describe("PublicRateLimiter", () => {
  it("allows the bucket's limit, then answers with a wait", () => {
    const limiter = new PublicRateLimiter();
    const { limit, windowMs } = PUBLIC_RATE_LIMITS["member-register"];
    const start = 1_000_000;

    for (let index = 0; index < limit; index += 1) {
      expect(limiter.hit("member-register", "10.0.0.1", start + index)).toBe(0);
    }
    const wait = limiter.hit("member-register", "10.0.0.1", start + limit);
    expect(wait).toBeGreaterThan(0);
    expect(wait).toBeLessThanOrEqual(windowMs / 1000);
  });

  it("counts each IP and each bucket on its own", () => {
    const limiter = new PublicRateLimiter();
    const { limit } = PUBLIC_RATE_LIMITS["device-link-start"];
    for (let index = 0; index < limit; index += 1) limiter.hit("device-link-start", "10.0.0.1");

    expect(limiter.hit("device-link-start", "10.0.0.1")).toBeGreaterThan(0);
    expect(limiter.hit("device-link-start", "10.0.0.2")).toBe(0);
    expect(limiter.hit("device-link-poll", "10.0.0.1")).toBe(0);
  });

  it("lets the new phone poll every 3 seconds for the whole 10 minutes", () => {
    expect(PUBLIC_RATE_LIMITS["device-link-poll"].limit).toBeGreaterThanOrEqual(200);
  });

  it("forgets a request once the window has passed", () => {
    const limiter = new PublicRateLimiter();
    const { limit, windowMs } = PUBLIC_RATE_LIMITS["device-link-start"];
    for (let index = 0; index < limit; index += 1) limiter.hit("device-link-start", "ip", 0);
    expect(limiter.hit("device-link-start", "ip", windowMs)).toBe(0);
  });
});

describe("Photos (personal data, A-33)", () => {
  it("recognizes JPEG and PNG by their first bytes", () => {
    expect(imageExtension(JPEG)).toBe("jpg");
    expect(imageExtension(PNG)).toBe("png");
  });

  it("refuses anything else, whatever it is called", () => {
    expect(imageExtension(Buffer.from("GIF89a"))).toBeNull();
    expect(imageExtension(Buffer.from("<svg xmlns=…>"))).toBeNull();
    expect(imageExtension(Buffer.from([0xff, 0xd8]))).toBeNull();
  });

  it("saves under UPLOAD_DIR with a server-made key, readable by the owner only", async () => {
    const photos = new PhotoStorageService();
    const key = await photos.save("riders", { buffer: JPEG, size: JPEG.length });

    expect(key).toMatch(/^riders\/[0-9a-f-]{36}\.jpg$/);
    const path = photos.pathOf(key);
    expect(path.startsWith(uploadDir)).toBe(true);
    expect(await readFile(path)).toEqual(JPEG);
    expect((await stat(path)).mode & 0o777).toBe(0o600);

    await photos.remove(key);
    await expect(stat(path)).rejects.toThrow();
  });

  it("refuses a missing, empty, too large or non-image upload", async () => {
    const photos = new PhotoStorageService();
    const big = Buffer.alloc(MAX_PHOTO_BYTES + 1, 0);
    JPEG.copy(big);

    for (const file of [
      undefined,
      { buffer: Buffer.alloc(0), size: 0 },
      { buffer: big, size: big.length },
      { buffer: Buffer.from("not an image"), size: 12 },
    ]) {
      await expect(photos.save("motorcycles", file)).rejects.toMatchObject({
        code: "UPLOAD_INVALID_IMAGE",
      });
    }
  });

  it("never resolves a key outside UPLOAD_DIR", () => {
    const photos = new PhotoStorageService();
    expect(() => photos.pathOf("../../etc/passwd")).toThrow();
    expect(() => photos.pathOf("/etc/passwd")).toThrow();
  });
});

describe("toMemberProfile", () => {
  const row = {
    id: "8b4f6f0e-7c55-4a8a-9d6e-3f1b7d0c2a11",
    phone: "+85512345678",
    createdAt: new Date("2026-11-02T00:00:00.000Z"),
    riderProfile: {
      fullName: "Sokha",
      institution: "AUPP",
      studentId: null,
      phoneVerifiedAt: null,
      photoKey: "riders/abc.jpg",
    },
  };

  it("says whether a photo exists, never where it is", () => {
    const profile = toMemberProfile(row);
    expect(profile.hasPhoto).toBe(true);
    expect(JSON.stringify(profile)).not.toContain("riders/");
    expect(profile.phoneVerified).toBe(false);
  });

  it("refuses an account that is not a member", () => {
    expect(() => toMemberProfile({ ...row, riderProfile: null })).toThrow();
  });
});
