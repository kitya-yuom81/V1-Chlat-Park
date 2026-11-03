import { Injectable } from "@nestjs/common";
import argon2 from "argon2";

/**
 * The Argon2id parameters (AUTH-002): the OWASP baseline — 19 MiB of memory,
 * 2 iterations, 1 lane. Each hash carries its own random salt and its own
 * parameters, so raising these later does not break existing hashes.
 */
const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

/**
 * Hashes and verifies passwords.
 *
 * The plaintext password lives only inside these two calls. It is never
 * stored, logged or returned (AUTH-003).
 */
@Injectable()
export class PasswordService {
  /**
   * A hash of a random password, computed once.
   *
   * When somebody signs in with an email that does not exist, the service
   * still runs a full Argon2 verify against this hash. Without it, "unknown
   * email" would answer in 1 ms and "wrong password" in 50 ms — and that
   * difference would tell an attacker which emails have accounts.
   */
  private dummyHash: Promise<string> | undefined;

  /** Hash a new password. */
  hash(password: string): Promise<string> {
    return argon2.hash(password, ARGON2_OPTIONS);
  }

  /**
   * Does the password match the stored hash?
   *
   * A malformed hash counts as "no match" rather than an error: the caller
   * must answer `AUTH_INVALID_CREDENTIALS` either way.
   */
  async verify(hash: string, password: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, password);
    } catch {
      return false;
    }
  }

  /** Burn the same time as a real verify, and always answer "no match". */
  async verifyDummy(password: string): Promise<false> {
    this.dummyHash ??= this.hash(`dummy-${Math.random()}-${Date.now()}`);
    await this.verify(await this.dummyHash, password);
    return false;
  }
}
