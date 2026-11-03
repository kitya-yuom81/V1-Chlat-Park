import type { GuestSession, MemberDashboard, PublicSite } from "@chlat/contracts";
import type { Route } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { apiFetch, ApiError, type ApiFetchOptions } from "@/lib/api/client";
import { getAccessToken, hasRefreshToken, lookupActor, type ActorLookup } from "@/lib/auth/session";

/**
 * The rider pages' server-side access to the API.
 *
 * A **member** is signed in with the same HttpOnly cookies as staff (the API
 * issues them at registration or when a guard approves a new phone). A
 * **guest** has no account: the guest credential the API issued at entry is
 * kept in its own HttpOnly cookie, so this browser — and only this browser —
 * can open the guest's parking again. Neither ever reaches JavaScript.
 */

/** The guest credential (a 43-character secret). */
export const GUEST_COOKIE = "chlat_guest";
/** The guest's current entry QR, so a reload shows the same code. */
export const GUEST_QR_COOKIE = "chlat_guest_qr";
/** The parking site whose poster this browser scanned last (its code). */
export const SITE_COOKIE = "chlat_site";

const currentLookup = cache(async (): Promise<ActorLookup> => lookupActor());

/** The result of {@link requireMember}. */
export type MemberAccess =
  | { kind: "ok"; token: string; me: MemberDashboard }
  | { kind: "notMember" }
  | { kind: "unavailable" };

/**
 * The signed-in member and their dashboard (`GET /members/me`), or a redirect.
 *
 * - Nobody signed in → renew the session, or the "sign in on this phone"
 *   page (a member has no password), then back to `path`.
 * - Signed in as staff → `notMember`.
 * - The API did not answer → `unavailable` (the page offers "Try again").
 */
export async function requireMember(locale: string, path: string): Promise<MemberAccess> {
  const [token, lookup] = await Promise.all([getAccessToken(), currentLookup()]);
  if (lookup.kind === "unavailable") return { kind: "unavailable" };
  if (!token || lookup.kind === "signedOut") redirect(await memberSignInUrl(locale, path));
  if (lookup.actor.role !== "user") return { kind: "notMember" };

  const me = await memberGet<MemberDashboard>(token, locale, path, "/members/me");
  return me.ok ? { kind: "ok", token, me: me.data } : { kind: "unavailable" };
}

/** Is a member signed in on this browser? (No redirect; for the poster page.) */
export async function memberSignedIn(): Promise<boolean> {
  const lookup = await currentLookup();
  return lookup.kind === "ok" && lookup.actor.role === "user";
}

/** Why a rider page has no data. */
export interface RiderLoadError {
  code: string;
  message: string;
  status: number;
}

export type RiderResult<T> = { ok: true; data: T } | { ok: false; error: RiderLoadError };

/** `GET` a member route for a page at `path`; an expired session renews itself. */
export async function memberGet<T>(
  token: string,
  locale: string,
  path: string,
  apiPath: string,
  query?: ApiFetchOptions["query"],
): Promise<RiderResult<T>> {
  try {
    return {
      ok: true,
      data: await apiFetch<T>({ path: apiPath, token, query, cache: "no-store" }),
    };
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) {
      redirect(await memberSignInUrl(locale, path));
    }
    return { ok: false, error: toLoadError(error) };
  }
}

/** Where to send a member with no valid access token. */
export async function memberSignInUrl(locale: string, path: string): Promise<Route> {
  const next = encodeURIComponent(path);
  return (
    (await hasRefreshToken())
      ? `/api/session/refresh?next=${next}`
      : `/${locale}/signin?next=${next}`
  ) as Route;
}

// ---------------------------------------------------------------------------
// Guests
// ---------------------------------------------------------------------------

/** The guest credential this browser keeps, if any. */
export async function guestCredential(): Promise<string | null> {
  return (await cookies()).get(GUEST_COOKIE)?.value ?? null;
}

/** The guest entry QR this browser keeps, if any (the token and when it ends). */
export async function guestEntryQr(): Promise<{ token: string; expiresAt: string } | null> {
  const raw = (await cookies()).get(GUEST_QR_COOKIE)?.value;
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as { token?: unknown; expiresAt?: unknown };
    return typeof value.token === "string" && typeof value.expiresAt === "string"
      ? { token: value.token, expiresAt: value.expiresAt }
      : null;
  } catch {
    return null;
  }
}

/** `POST /guest/session` with this browser's credential, or `null` for no guest. */
export async function loadGuestSession(): Promise<RiderResult<GuestSession> | null> {
  const credential = await guestCredential();
  if (!credential) return null;
  try {
    return {
      ok: true,
      data: await apiFetch<GuestSession>({
        path: "/guest/session",
        method: "POST",
        body: { credential },
        cache: "no-store",
      }),
    };
  } catch (error) {
    return { ok: false, error: toLoadError(error) };
  }
}

// ---------------------------------------------------------------------------
// Sites
// ---------------------------------------------------------------------------

/** What `publicSite` answers when the API cannot be reached (not "unknown site"). */
export const SITE_UNAVAILABLE = "unavailable" as const;

/**
 * `GET /public/sites/{code}` — a site's name and price, `null` if the API
 * does not know it, or `SITE_UNAVAILABLE` when the API is down: a rider must
 * never be told "unknown site" because of an outage.
 */
export async function publicSite(
  code: string | undefined | null,
): Promise<PublicSite | null | typeof SITE_UNAVAILABLE> {
  if (!code || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(code) || code.length > 64) return null;
  try {
    return await apiFetch<PublicSite>({ path: `/public/sites/${code}`, cache: "no-store" });
  } catch (error) {
    return error instanceof ApiError && error.status < 500 ? null : SITE_UNAVAILABLE;
  }
}

/**
 * True when a guest's parking could not be loaded because the API is down or
 * busy, not because the guest credential is no longer valid. The page then
 * says "Try again" instead of sending the guest to recovery (which would
 * sign this phone out of the parking).
 */
export function guestUnavailable(result: RiderResult<GuestSession> | null): boolean {
  return !!result && !result.ok && (result.error.status >= 500 || result.error.status === 429);
}

/** The site code this browser scanned last (from the poster page). */
export async function rememberedSiteCode(): Promise<string | null> {
  return (await cookies()).get(SITE_COOKIE)?.value ?? null;
}

function toLoadError(error: unknown): RiderLoadError {
  if (error instanceof ApiError) {
    return { code: error.code, message: error.message, status: error.status };
  }
  return { code: "SERVICE_UNAVAILABLE", message: "The API could not be reached.", status: 503 };
}
