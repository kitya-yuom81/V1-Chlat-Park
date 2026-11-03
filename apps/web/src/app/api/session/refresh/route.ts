import { type NextRequest, NextResponse } from "next/server";

import { API_PREFIX } from "@chlat/contracts/prefix";

import {
  ACCESS_COOKIE,
  cookieOptions,
  type IssuedTokens,
  REFRESH_COOKIE,
  REFRESH_MAX_AGE_SECONDS,
  safeNextPath,
} from "@/lib/auth/cookie-options";
import { internalApiUrl } from "@/lib/auth/session";

/**
 * `GET /api/session/refresh?next=/en/admin/revenue` — renew an expired
 * sign-in, then go back.
 *
 * The access token lives 15 minutes. When an admin page finds it gone or
 * expired but a refresh token is still there, it sends the browser here: the
 * refresh token is exchanged at `POST /auth/refresh` (which rotates it), the
 * new tokens go into the cookies, and the browser returns to the page. A
 * page cannot set cookies itself; a route handler can.
 *
 * If the refresh fails (expired, revoked, reused), the cookies are cleared
 * and the browser goes to the sign-in page.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const nextParam = request.nextUrl.searchParams.get("next");
  const locale = nextParam?.startsWith("/km") ? "km" : "en";
  const next = safeNextPath(nextParam, locale);
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

  const toLogin = () => {
    // A guard goes back to the tablet's own sign-in (Guard ID), a member to
    // the new-phone sign-in, everyone else to the staff sign-in (email).
    // A member has no password: they sign in again on this phone with a guard.
    const signIn = next.startsWith(`/${locale}/guard`)
      ? "guard/login"
      : next.startsWith(`/${locale}/me`)
        ? "signin"
        : "login";
    const url = new URL(`/${locale}/${signIn}`, request.url);
    url.searchParams.set("next", next);
    const response = NextResponse.redirect(url);
    response.cookies.delete(ACCESS_COOKIE);
    response.cookies.delete(REFRESH_COOKIE);
    return response;
  };

  if (!refreshToken) {
    return toLogin();
  }

  try {
    const answer = await fetch(`${internalApiUrl()}${API_PREFIX}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ refreshToken }),
      cache: "no-store",
    });
    const payload = (await answer.json().catch(() => null)) as { data?: IssuedTokens } | null;
    if (!answer.ok || !payload?.data) {
      return toLogin();
    }

    const response = NextResponse.redirect(new URL(next, request.url));
    response.cookies.set(
      ACCESS_COOKIE,
      payload.data.accessToken,
      cookieOptions(payload.data.expiresIn),
    );
    response.cookies.set(
      REFRESH_COOKIE,
      payload.data.refreshToken,
      cookieOptions(REFRESH_MAX_AGE_SECONDS),
    );
    return response;
  } catch {
    return toLogin();
  }
}
