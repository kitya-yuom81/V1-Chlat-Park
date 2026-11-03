import { Injectable } from "@nestjs/common";

import { getEnv } from "../../config/env.js";

/** At most this many sign-in attempts per email per window (AUTH-008). */
const EMAIL_LIMIT = 5;

/**
 * The sign-in rate limit (AUTH-008).
 *
 * Two counters, both over a 15-minute window:
 *
 * - **per IP** — `RATE_LIMIT_LOGIN_LIMIT` attempts (10). Stops one machine
 *   from trying many passwords against many accounts.
 * - **per email** — 5 attempts. Stops many machines from trying many
 *   passwords against one account.
 *
 * Every attempt counts, right or wrong; a successful sign-in clears the email
 * counter, so a guard who mistyped twice is not punished after getting it
 * right.
 *
 * **Limitation (fine for the MVP):** the counters live in this process's
 * memory. They reset on restart and are not shared between two API
 * instances. When the API runs more than one instance, move them to Redis or
 * Postgres.
 */
@Injectable()
export class LoginRateLimiter {
  private readonly byIp = new Map<string, number[]>();
  private readonly byEmail = new Map<string, number[]>();

  /**
   * Record one attempt.
   *
   * @returns `0` when the attempt may go ahead, otherwise how many seconds
   *          the caller must wait (the `Retry-After` value).
   */
  hit(ip: string, email: string, now = Date.now()): number {
    const { RATE_LIMIT_LOGIN_TTL_MS: windowMs, RATE_LIMIT_LOGIN_LIMIT: ipLimit } = getEnv();

    const ipHits = this.recent(this.byIp, ip, now, windowMs);
    const emailHits = this.recent(this.byEmail, email, now, windowMs);

    const ipWait = ipHits.length >= ipLimit ? waitSeconds(ipHits, windowMs, now) : 0;
    const emailWait = emailHits.length >= EMAIL_LIMIT ? waitSeconds(emailHits, windowMs, now) : 0;
    const wait = Math.max(ipWait, emailWait);

    if (wait > 0) {
      return wait;
    }

    ipHits.push(now);
    emailHits.push(now);
    return 0;
  }

  /** Forget the email's attempts after a successful sign-in. */
  clearEmail(email: string): void {
    this.byEmail.delete(email);
  }

  /** The attempts inside the window, with older ones dropped. */
  private recent(store: Map<string, number[]>, key: string, now: number, windowMs: number) {
    // Keep the maps from growing forever with keys nobody uses any more.
    if (store.size > 10_000) {
      for (const [otherKey, otherHits] of store) {
        if (otherHits.every((time) => now - time >= windowMs)) store.delete(otherKey);
      }
    }

    const hits = (store.get(key) ?? []).filter((time) => now - time < windowMs);
    store.set(key, hits);
    return hits;
  }
}

/** Seconds until the oldest attempt in the window falls out of it. */
function waitSeconds(hits: number[], windowMs: number, now: number): number {
  const oldest = Math.min(...hits);
  return Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
}
