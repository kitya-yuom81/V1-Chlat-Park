import { randomInt } from "node:crypto";

/**
 * The guest's recovery code: `XXXX-XXXX` from 32 characters that cannot be
 * confused when read aloud or copied from a screen — no I, O, 0 or 1
 * (ADR-014 §4). 32⁸ ≈ 10¹² codes, from the operating system's secure random
 * source.
 *
 * The code alone never authorizes anything: a recovery needs the site, the
 * plate **and** the code, and is strictly rate-limited.
 */
export const RECOVERY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function newRecoveryCode(): string {
  let code = "";
  for (let index = 0; index < 8; index += 1) {
    if (index === 4) code += "-";
    code += RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)];
  }
  return code;
}
