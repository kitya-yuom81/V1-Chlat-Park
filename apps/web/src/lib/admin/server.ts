import type { Route } from "next";
import { redirect } from "next/navigation";
import { cache } from "react";

import { apiFetch, ApiError, type ApiFetchOptions } from "@/lib/api/client";
import {
  getAccessToken,
  hasRefreshToken,
  lookupActor,
  type ActorLookup,
  type SessionActor,
} from "@/lib/auth/session";

/**
 * The admin console's server-side access to the API.
 *
 * Every admin page runs on the server: it reads the access token from the
 * HttpOnly cookie and forwards it to the API, so no token ever reaches the
 * browser's JavaScript. The API is the only authority on permissions; the
 * console only decides what to show.
 */

/** The actor, once per request even when the layout and the page both ask. */
const currentLookup = cache(async (): Promise<ActorLookup> => lookupActor());

/** The result of {@link requireAdmin}. */
export type AdminAccess =
  | { kind: "ok"; token: string; actor: SessionActor }
  | { kind: "forbidden"; actor: SessionActor }
  | { kind: "unavailable" };

/**
 * The signed-in super admin, or a redirect.
 *
 * - Nobody signed in, but a refresh token is there → renew the session and
 *   come back to `path`.
 * - Nobody signed in at all → the sign-in page, then back to `path`.
 * - Signed in but not a super admin → `forbidden` (the page says so).
 * - The API did not answer → `unavailable` (the page offers "Try again";
 *   it does **not** send the admin to sign in, which could not help).
 */
export async function requireAdmin(locale: string, path: string): Promise<AdminAccess> {
  const [token, lookup] = await Promise.all([getAccessToken(), currentLookup()]);

  if (lookup.kind === "unavailable") {
    return { kind: "unavailable" };
  }
  if (!token || lookup.kind === "signedOut") {
    redirect(await signInUrl(locale, path));
  }
  if (lookup.actor.role !== "super_admin") {
    return { kind: "forbidden", actor: lookup.actor };
  }
  return { kind: "ok", token, actor: lookup.actor };
}

/** The actor for the layout's chrome, without redirecting. */
export async function adminActor(): Promise<SessionActor | null> {
  const lookup = await currentLookup();
  return lookup.kind === "ok" ? lookup.actor : null;
}

/** The {@link AdminLoadError} of a page whose access check found the API down. */
export const API_UNAVAILABLE: AdminLoadError = {
  kind: "unavailable",
  message: "The API could not be reached.",
  requestId: null,
};

/** What a page shows when the API refused or failed. */
export interface AdminLoadError {
  kind: "forbidden" | "invalid" | "unavailable";
  message: string;
  requestId: string | null;
}

/** The answer of {@link adminGet}: the data, or why there is none. */
export type AdminResult<T> = { ok: true; data: T } | { ok: false; error: AdminLoadError };

/**
 * `GET` an admin endpoint for a page at `path`.
 *
 * An expired session (401) renews itself and comes back to the page.
 * Any other failure becomes an {@link AdminLoadError} the page renders —
 * a broken panel never crashes the console.
 */
export async function adminGet<T>(
  token: string,
  locale: string,
  path: string,
  apiPath: string,
  query?: ApiFetchOptions["query"],
): Promise<AdminResult<T>> {
  try {
    const data = await apiFetch<T>({ path: apiPath, token, query, cache: "no-store" });
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) {
      redirect(await signInUrl(locale, path));
    }
    if (error instanceof ApiError) {
      return {
        ok: false,
        error: {
          kind: error.isForbidden ? "forbidden" : error.status === 400 ? "invalid" : "unavailable",
          message: error.message,
          requestId: error.requestId ?? null,
        },
      };
    }
    return {
      ok: false,
      error: {
        kind: "unavailable",
        message: "The API could not be reached.",
        requestId: null,
      },
    };
  }
}

/** Where to send a visitor with no valid access token. */
async function signInUrl(locale: string, path: string): Promise<Route> {
  const next = encodeURIComponent(path);
  return (
    (await hasRefreshToken())
      ? `/api/session/refresh?next=${next}`
      : `/${locale}/login?next=${next}`
  ) as Route;
}

/** `?a=1&b=2` from the defined values only. */
export function queryString(values: Record<string, string | number | undefined | null>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}
