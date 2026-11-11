import { createHmac } from "node:crypto";

import { Injectable } from "@nestjs/common";
import { DEFAULT_PROVINCE, normalizePlateOrNull } from "@chlat/contracts";

import { ApiException } from "../../common/errors/api-exception.js";
import { getEnv } from "../../config/env.js";

/** A plate, as the API stores it. */
export interface PlateIdentity {
  /** Exactly what the guard typed (trimmed). Kept for reference. */
  original: string;
  /** The province code (`PP` = Phnom Penh). The plate is the province and the number. */
  province: string;
  /** The form the system compares: `1ab 2345` → `1AB2345` (ADR-007). */
  normalized: string;
  /** `HMAC-SHA256(PLATE_PEPPER, normalized)`, hex. Counts guests without keeping plates. */
  digest: string;
}

/**
 * Turns a typed plate into the three values a session stores.
 *
 * The normalization rules live in `@chlat/contracts` (`normalizePlate`), so
 * the guard's screen previews exactly what the API will store. This service
 * adds the server-only part: the **digest**.
 *
 * **Why a digest.** The admin console counts *people* ("how many different
 * motorcycles parked this month?") without keeping readable plates forever —
 * the readable plate is redacted after 90 days (ADR-009), the digest stays.
 * The digest is keyed with `PLATE_PEPPER`, a server secret, so nobody can
 * rebuild the plate by hashing every possible plate (ADR-010). Cambodian
 * plates are a small space; a plain SHA-256 would be reversed in seconds.
 */
@Injectable()
export class PlateService {
  /**
   * Normalize and digest a typed plate.
   *
   * @throws {ApiException} `PARK_PLATE_INVALID` when nothing meaningful is
   *         left after removing spaces and hyphens (`"---"`).
   */
  identify(raw: string, province: string = DEFAULT_PROVINCE): PlateIdentity {
    const original = raw.trim();
    const normalized = normalizePlateOrNull(original);

    if (normalized === null) {
      throw new ApiException("PARK_PLATE_INVALID", "The plate has no letters or digits.", {
        plateId: "empty after removing spaces and hyphens",
      });
    }

    return { original, province, normalized, digest: this.digest(normalized, province) };
  }

  /**
   * The keyed digest of an already-normalized plate. A Phnom Penh plate keeps
   * the digest it had before provinces existed, so older counts still match.
   */
  digest(normalized: string, province: string = DEFAULT_PROVINCE): string {
    const value = province === DEFAULT_PROVINCE ? normalized : `${province}:${normalized}`;
    return createHmac("sha256", getEnv().PLATE_PEPPER).update(value, "utf8").digest("hex");
  }
}
