import { createHmac } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { ApiException } from "../../common/errors/api-exception.js";
import { PlateService } from "./plate.service.js";

const PEPPER = "unit-plate-pepper-0000000000";

// The service reads the pepper from the validated environment. Test-only
// placeholders, set before the first `getEnv()` call caches them.
beforeAll(() => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://chlat:chlat@localhost:5432/unused",
    JWT_ACCESS_SECRET: "unit-access-secret-not-a-real-secret-00000000",
    JWT_REFRESH_SECRET: "unit-refresh-secret-not-a-real-secret-0000000",
    PLATE_PEPPER: PEPPER,
    ENCRYPTION_KEY: "unit-encryption-key-000000000",
    SMARTPASS_SECRET: "unit-smartpass-secret-00000000000000000",
    CORS_ORIGINS: "http://localhost:3000",
  });
});

describe("PlateService (SESSION-004, SESSION-005)", () => {
  const plates = new PlateService();

  it("keeps the original, normalizes, and digests the normalized form", () => {
    const plate = plates.identify("  1ab-2345 ");

    expect(plate.original).toBe("1ab-2345");
    expect(plate.normalized).toBe("1AB2345");
    expect(plate.digest).toBe(createHmac("sha256", PEPPER).update("1AB2345").digest("hex"));
  });

  it("gives every spelling of one plate the same digest", () => {
    const digests = ["1AB-2345", "1ab 2345", "1AB2345"].map((raw) => plates.identify(raw).digest);
    expect(new Set(digests).size).toBe(1);
  });

  it("is keyed: the digest is not a plain SHA-256 of the plate", () => {
    const plain = createHmac("sha256", "").update("1AB2345").digest("hex");
    expect(plates.identify("1AB2345").digest).not.toBe(plain);
  });

  it("rejects a plate with nothing left after normalization", () => {
    expect(() => plates.identify("- -")).toThrow(ApiException);

    try {
      plates.identify("---");
    } catch (error) {
      expect((error as ApiException).code).toBe("PARK_PLATE_INVALID");
    }
  });
});
