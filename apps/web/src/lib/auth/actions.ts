"use server";

import type { Route } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { API_PREFIX } from "@chlat/contracts/prefix";

import {
  ACCESS_COOKIE,
  cookieOptions,
  type IssuedTokens,
  REFRESH_COOKIE,
  REFRESH_MAX_AGE_SECONDS,
  safeNextPath,
} from "./cookie-options";
import { internalApiUrl } from "./session";

/** What the sign-in form shows after a failed attempt. */
export interface SignInState {
  error: "invalid" | "suspended" | "rateLimited" | "unavailable" | null;
  /** The email typed, so the form keeps it after a failed attempt (never the password). */
  email: string;
}

/**
 * Sign a staff member in: `POST /auth/login` with an email and a password.
 *
 * On success the tokens go into this site's HttpOnly cookies and the
 * browser goes to `next` (a path on this site only). On failure the form
 * shows one message — the API never says whether the email exists.
 */
export async function signInAction(_previous: SignInState, form: FormData): Promise<SignInState> {
  const locale = form.get("locale") === "km" ? "km" : "en";
  const email = String(form.get("email") ?? "").trim();
  const password = String(form.get("password") ?? "");
  const next = safeNextPath(form.get("next"), locale);

  if (!email || !password) {
    return { error: "invalid", email };
  }

  let response: Response;
  try {
    response = await fetch(`${internalApiUrl()}${API_PREFIX}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
    });
  } catch {
    return { error: "unavailable", email };
  }

  const payload = (await response.json().catch(() => null)) as {
    data?: IssuedTokens;
    error?: { code?: string };
  } | null;

  if (!response.ok || !payload?.data) {
    const code = payload?.error?.code;
    if (code === "AUTH_ACCOUNT_SUSPENDED") return { error: "suspended", email };
    if (code === "RATE_LIMITED") return { error: "rateLimited", email };
    if (response.status === 400 || response.status === 401) return { error: "invalid", email };
    return { error: "unavailable", email };
  }

  await keepTokens(payload.data);
  redirect(next as Route);
}

/** Sign out: end the session at the API, forget the cookies, go to the sign-in page. */
export async function signOutAction(form: FormData): Promise<void> {
  const locale = form.get("locale") === "km" ? "km" : "en";
  const jar = await cookies();
  const accessToken = jar.get(ACCESS_COOKIE)?.value;
  const refreshToken = jar.get(REFRESH_COOKIE)?.value;

  if (accessToken) {
    try {
      await fetch(`${internalApiUrl()}${API_PREFIX}/auth/logout`, {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
        cache: "no-store",
      });
    } catch {
      // A failed sign-out must not keep the browser signed in: the cookies
      // are cleared below whatever the API said.
    }
  }

  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
  // The guard tablet signs out to its own sign-in page (Guard ID).
  redirect((form.get("to") === "guard" ? `/${locale}/guard/login` : `/${locale}/login`) as Route);
}

/** Put freshly issued tokens into this site's cookies. */
async function keepTokens(tokens: IssuedTokens): Promise<void> {
  const jar = await cookies();
  jar.set(ACCESS_COOKIE, tokens.accessToken, cookieOptions(tokens.expiresIn));
  jar.set(REFRESH_COOKIE, tokens.refreshToken, cookieOptions(REFRESH_MAX_AGE_SECONDS));
}
