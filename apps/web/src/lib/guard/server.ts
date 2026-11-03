import type { ParkingSite } from "@chlat/contracts";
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
import { isUuid } from "@/lib/validation/uuid";

/**
 * The guard tablet's server-side access to the API.
 *
 * Like the admin console, every guard page runs on the server: the access
 * token stays in its HttpOnly cookie and is forwarded in the
 * `Authorization` header. The API decides what a guard may do — including
 * which sites, through `GET /auth/me/sites` and the site lock on every route.
 */

/** The actor, once per request even when the layout and the page both ask. */
const currentLookup = cache(async (): Promise<ActorLookup> => lookupActor());

/** A site as the tablet uses it. */
export type GuardSite = Pick<ParkingSite, "id" | "code" | "name" | "currency" | "timeZone">;

/** The result of {@link requireGuard}. */
export type GuardAccess =
  | {
      kind: "ok";
      token: string;
      actor: SessionActor;
      /** Every site this guard is assigned to, oldest first. */
      sites: GuardSite[];
      /** The site the guard works at now (`?site=`, else the first one). */
      site: GuardSite;
    }
  | { kind: "notGuard"; actor: SessionActor }
  | { kind: "noSites"; actor: SessionActor }
  | { kind: "unavailable" };

/**
 * The signed-in guard and the site they work at, or a redirect.
 *
 * - Nobody signed in → renew the session, or the guard sign-in page, then
 *   back to `path`.
 * - Signed in, but not a guard → `notGuard` (the page says so).
 * - A guard with no site assigned → `noSites`.
 * - The API did not answer → `unavailable` ("Try again", no sign-in).
 *
 * `siteParam` is the `?site=` of the address. An unknown or unassigned id
 * falls back to the guard's first site: the address can only choose among
 * the sites the API lists, never widen them.
 */
export async function requireGuard(
  locale: string,
  path: string,
  siteParam?: string | null,
): Promise<GuardAccess> {
  const [token, lookup] = await Promise.all([getAccessToken(), currentLookup()]);

  if (lookup.kind === "unavailable") {
    return { kind: "unavailable" };
  }
  if (!token || lookup.kind === "signedOut") {
    redirect(await guardSignInUrl(locale, path));
  }
  if (lookup.actor.role !== "guard") {
    return { kind: "notGuard", actor: lookup.actor };
  }

  let sites: GuardSite[];
  try {
    const answer = await apiFetch<{ data: ParkingSite[] }>({
      path: "/auth/me/sites",
      token,
      cache: "no-store",
    });
    sites = answer.data.map((site) => ({
      id: site.id,
      code: site.code,
      name: site.name,
      currency: site.currency,
      timeZone: site.timeZone,
    }));
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) {
      redirect(await guardSignInUrl(locale, path));
    }
    return { kind: "unavailable" };
  }

  const first = sites[0];
  if (!first) {
    return { kind: "noSites", actor: lookup.actor };
  }
  const chosen =
    siteParam && isUuid(siteParam) ? sites.find((site) => site.id === siteParam) : undefined;
  return { kind: "ok", token, actor: lookup.actor, sites, site: chosen ?? first };
}

/** The actor for the layout's chrome, without redirecting. */
export async function guardActor(): Promise<SessionActor | null> {
  const lookup = await currentLookup();
  return lookup.kind === "ok" ? lookup.actor : null;
}

/** Why a guard page has no data. */
export interface GuardLoadError {
  kind: "forbidden" | "notFound" | "invalid" | "unavailable";
  code: string;
  message: string;
  requestId: string | null;
}

/** The answer of {@link guardGet}: the data, or why there is none. */
export type GuardResult<T> = { ok: true; data: T } | { ok: false; error: GuardLoadError };

/**
 * `GET` an API route for a guard page at `path`. An expired session renews
 * itself and comes back to the page; any other failure is returned for the
 * page to show.
 */
export async function guardGet<T>(
  token: string,
  locale: string,
  path: string,
  apiPath: string,
  query?: ApiFetchOptions["query"],
): Promise<GuardResult<T>> {
  try {
    const data = await apiFetch<T>({ path: apiPath, token, query, cache: "no-store" });
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError && error.isUnauthorized) {
      redirect(await guardSignInUrl(locale, path));
    }
    if (error instanceof ApiError) {
      return {
        ok: false,
        error: {
          kind: error.isForbidden
            ? "forbidden"
            : error.status === 404
              ? "notFound"
              : error.status === 400
                ? "invalid"
                : "unavailable",
          code: error.code,
          message: error.message,
          requestId: error.requestId ?? null,
        },
      };
    }
    return {
      ok: false,
      error: {
        kind: "unavailable",
        code: "SERVICE_UNAVAILABLE",
        message: "The API could not be reached.",
        requestId: null,
      },
    };
  }
}

/** Where to send a guard with no valid access token. */
export async function guardSignInUrl(locale: string, path: string): Promise<Route> {
  const next = encodeURIComponent(path);
  return (
    (await hasRefreshToken())
      ? `/api/session/refresh?next=${next}`
      : `/${locale}/guard/login?next=${next}`
  ) as Route;
}
