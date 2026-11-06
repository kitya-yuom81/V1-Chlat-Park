import { Injectable } from "@nestjs/common";

import { ApiException } from "../errors/api-exception.js";

/**
 * The limits of the public routes that are not sign-in (ADR-014 §8).
 *
 * Every public route with a body names a `rateLimitBucket` in its contract.
 * The sign-in route has its own limiter (`LoginRateLimiter`); these are the
 * others. Each limit is per IP address, over the window given.
 *
 * | Bucket | Limit | Why |
 * |---|---|---|
 * | `member-register` | 10 per hour | One phone registers once; a few retries are normal. |
 * | `device-link-start` | 10 per 15 min | A rider asks for a device QR, maybe twice. |
 * | `device-link-poll` | 400 per 15 min | The new phone checks every few seconds for up to 10 minutes. |
 * | `guest-entry` | 20 per 15 min | A guest parks once; a few retries, many guests behind one Wi-Fi. |
 * | `guest` | 600 per 15 min | The guest's page refreshes its status while parked. |
 * | `guest-recover` | 5 per 15 min | Recovery guesses a code: kept strict (ADR-014 §4). |
 * | `test-bank` | 60 per 15 min | The demo's "pay" button. Development only. |
 * | `plate-lookup` | 30 per 15 min | The wall poster: a rider types their plate once or twice. Kept low so plates cannot be listed. |
 * | `plate-pay` | 600 per 15 min | The wall page checks the payment every few seconds. |
 *
 * The campus Wi-Fi puts many students behind one IP, which is why the
 * numbers are generous. They stop a script, not a crowd.
 */
export const PUBLIC_RATE_LIMITS = {
  "member-register": { limit: 10, windowMs: 60 * 60 * 1000 },
  "device-link-start": { limit: 10, windowMs: 15 * 60 * 1000 },
  "device-link-poll": { limit: 400, windowMs: 15 * 60 * 1000 },
  "guest-entry": { limit: 20, windowMs: 15 * 60 * 1000 },
  guest: { limit: 600, windowMs: 15 * 60 * 1000 },
  "guest-recover": { limit: 5, windowMs: 15 * 60 * 1000 },
  "test-bank": { limit: 60, windowMs: 15 * 60 * 1000 },
  "plate-lookup": { limit: 30, windowMs: 15 * 60 * 1000 },
  "plate-pay": { limit: 600, windowMs: 15 * 60 * 1000 },
} as const;

export type PublicRateLimitBucket = keyof typeof PUBLIC_RATE_LIMITS;

/** The most keys kept before old ones are swept out. */
const MAX_KEYS = 10_000;

/**
 * An in-memory, per-IP counter for the public routes.
 *
 * **Limitation (fine for the MVP):** like `LoginRateLimiter`, the counters
 * live in this process's memory. They reset on restart and are not shared
 * between two API instances.
 */
@Injectable()
export class PublicRateLimiter {
  private readonly hits = new Map<string, number[]>();

  /**
   * Count one request, or refuse it.
   *
   * @returns `0` when the request may go ahead, otherwise how many seconds
   *          the caller must wait (the `Retry-After` value).
   */
  hit(bucket: PublicRateLimitBucket, ip: string, now = Date.now()): number {
    const { limit, windowMs } = PUBLIC_RATE_LIMITS[bucket];
    const key = `${bucket}:${ip}`;

    if (this.hits.size > MAX_KEYS) {
      for (const [otherKey, times] of this.hits) {
        if (times.every((time) => now - time >= windowMs)) this.hits.delete(otherKey);
      }
    }

    const recent = (this.hits.get(key) ?? []).filter((time) => now - time < windowMs);
    this.hits.set(key, recent);

    if (recent.length >= limit) {
      const oldest = Math.min(...recent);
      return Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    }

    recent.push(now);
    return 0;
  }
}

/**
 * Count a request against its bucket, or refuse it with `429 RATE_LIMITED`
 * and a `Retry-After` header.
 */
export function enforcePublicRateLimit(
  limiter: PublicRateLimiter,
  bucket: PublicRateLimitBucket,
  ip: string | null,
  res: { setHeader(name: string, value: string): unknown },
): void {
  const wait = limiter.hit(bucket, ip ?? "unknown");
  if (wait > 0) {
    res.setHeader("Retry-After", String(wait));
    throw new ApiException("RATE_LIMITED", "Too many requests. Try again later.", {
      retryAfterSeconds: wait,
    });
  }
}
