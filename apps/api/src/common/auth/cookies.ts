import { createHmac, timingSafeEqual } from "node:crypto";

import type { Response } from "express";

import { API_PREFIX } from "@chlat/contracts";

import { getEnv } from "../../config/env.js";

/**
 * The authentication cookies (`specs/features/authentication/design.md` §1).
 *
 * | Cookie | Holds | Readable by JavaScript? | Path |
 * |---|---|---|---|
 * | `chlat_at` | the access token (JWT) | no — `HttpOnly` | `/` |
 * | `chlat_rt` | the refresh token | no — `HttpOnly` | `/api/v1/auth` only |
 * | `chlat_csrf` | the CSRF token | **yes** — the web app copies it into `X-CSRF-Token` | `/` |
 *
 * The refresh cookie is scoped to the auth routes, so the browser never sends
 * it anywhere else: the one token that can mint new sessions travels as little
 * as possible.
 */
export const ACCESS_COOKIE = "chlat_at";
export const REFRESH_COOKIE = "chlat_rt";
export const CSRF_COOKIE = "chlat_csrf";

/** The header a cookie-authenticated mutation must echo the CSRF token in. */
export const CSRF_HEADER = "x-csrf-token";

/** The refresh cookie's path: the auth routes only. */
const REFRESH_COOKIE_PATH = `${API_PREFIX}/auth`;

/**
 * Should the cookies carry `Secure`?
 *
 * Always in production. In local development the API runs on plain
 * `http://localhost`, and some browsers (Safari) drop a `Secure` cookie over
 * plain HTTP, so the flag is off there. The e2e suite also talks plain HTTP.
 */
function isSecure(): boolean {
  return getEnv().NODE_ENV === "production";
}

/** The three cookie values a sign-in or a refresh sets. */
export interface SessionCookies {
  accessToken: string;
  accessMaxAgeSeconds: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  csrfToken: string;
}

/** Set the session cookies on a response. */
export function setSessionCookies(res: Response, cookies: SessionCookies): void {
  const secure = isSecure();

  res.cookie(ACCESS_COOKIE, cookies.accessToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: cookies.accessMaxAgeSeconds * 1000,
  });

  res.cookie(REFRESH_COOKIE, cookies.refreshToken, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: REFRESH_COOKIE_PATH,
    expires: cookies.refreshExpiresAt,
  });

  // Not HttpOnly on purpose: the web app must read it to send the header.
  // It is useless on its own — it only proves the request came from a page
  // that can read this site's cookies.
  res.cookie(CSRF_COOKIE, cookies.csrfToken, {
    httpOnly: false,
    secure,
    sameSite: "lax",
    path: "/",
    expires: cookies.refreshExpiresAt,
  });
}

/** Clear the session cookies. The paths must match the ones they were set with. */
export function clearSessionCookies(res: Response): void {
  const secure = isSecure();

  res.clearCookie(ACCESS_COOKIE, { httpOnly: true, secure, sameSite: "lax", path: "/" });
  res.clearCookie(REFRESH_COOKIE, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: REFRESH_COOKIE_PATH,
  });
  res.clearCookie(CSRF_COOKIE, { httpOnly: false, secure, sameSite: "lax", path: "/" });
}

/**
 * Parse a `Cookie` request header into a map.
 *
 * Written by hand so the API needs no `cookie-parser` dependency: the format
 * is `name=value; name2=value2`, and a value may be URL-encoded.
 */
export function parseCookies(header: string | string[] | undefined): Record<string, string> {
  const raw = Array.isArray(header) ? header.join("; ") : header;
  const cookies: Record<string, string> = {};

  if (!raw) {
    return cookies;
  }

  for (const part of raw.split(";")) {
    const index = part.indexOf("=");
    if (index <= 0) continue;

    const name = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();

    // The first occurrence wins, the same rule browsers and `cookie` use.
    if (name && !(name in cookies)) {
      try {
        cookies[name] = decodeURIComponent(value);
      } catch {
        cookies[name] = value;
      }
    }
  }

  return cookies;
}

/**
 * The CSRF token of a session.
 *
 * It is an HMAC of the session id, so it is **bound to the session**
 * (AUTH-013): a CSRF token from one session is worthless in another, and the
 * server can check it without storing it anywhere.
 */
export function csrfTokenFor(sessionId: string): string {
  return createHmac("sha256", getEnv().JWT_REFRESH_SECRET)
    .update(`csrf:${sessionId}`)
    .digest("base64url");
}

/** Compare two strings in constant time. */
export function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
