import { createHash, randomBytes } from "node:crypto";

/**
 * Opaque bearer tokens: the entry QR's claim token today, the e-ticket's
 * token on Day 7 (ADR-008).
 *
 * - **Unguessable.** 32 bytes (256 bits) from the operating system's secure
 *   random source — never `Math.random`, a UUID, a timestamp or a counter
 *   (CLAIM-001). Guessing one is not a realistic attack.
 * - **Stored as a hash only.** The database keeps `SHA-256(token)`; the raw
 *   token leaves the server once, in the response that issues it (CLAIM-002).
 *   A database dump therefore contains no usable token.
 * - **A plain SHA-256 is enough.** A slow password hash protects a *weak*
 *   secret. A 256-bit random token is not weak, so a slow hash would only
 *   slow every scan down (ADR-008 §6).
 */

/** A new token: 32 random bytes, base64url — 43 characters, safe in a URL. */
export function newOpaqueToken(): string {
  return randomBytes(32).toString("base64url");
}

/** The value the database stores for a token: SHA-256, hex (64 characters). */
export function hashOpaqueToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}
