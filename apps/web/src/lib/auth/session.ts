import { cookies } from "next/headers";

import { API_PREFIX } from "@chlat/contracts/prefix";

/**
 * The session helper.
 *
 * The access token is delivered as an **HttpOnly** cookie by the API
 * (`POST /auth/login` sets it), so it is never readable from JavaScript and
 * never has to be put in `localStorage`. A page that needs the actor reads it
 * on the server and passes it to the API in the `Authorization` header.
 *
 * The refresh token is scoped to the auth routes so it is not attached to
 * every API call — see `specs/features/authentication/design.md`.
 */

/** The name of the access-token cookie. */
export const ACCESS_TOKEN_COOKIE = "chlat_at";

/** The name of the refresh-token cookie. */
export const REFRESH_TOKEN_COOKIE = "chlat_rt";

/** The actor, as the web app understands it. */
export interface SessionActor {
  userId: string;
  email: string | null;
  displayName: string | null;
  role: "super_admin" | "owner" | "guard" | "user";
  scopeKind: "platform" | "owned" | "assigned" | "self";
  /** The effective permissions, resolved by the API at request time. */
  permissions: string[];
}

/** The session, as the web app understands it. */
export interface Session {
  /** The actor, or `null` when nobody is signed in. */
  actor: SessionActor | null;
  /** The access token, for server-to-server calls. */
  accessToken: string | null;
}

/**
 * Read the access token from the request cookies.
 *
 * Returns `null` when there is no session — a signed-out visitor is a
 * normal state, not an error.
 */
export async function getAccessToken(): Promise<string | null> {
  const jar = await cookies();
  return jar.get(ACCESS_TOKEN_COOKIE)?.value ?? null;
}

/**
 * Read the current session.
 *
 * The actor is *not* decoded from the token: the token is opaque to the web
 * app, and the actor context comes from `GET /auth/me`. This helper returns
 * the token only; use {@link loadSession} for the actor.
 */
export async function loadSession(): Promise<Session> {
  const accessToken = await getAccessToken();
  return { actor: null, accessToken };
}

/**
 * Who is signed in, and whether the API could tell.
 *
 * "Signed out" and "the API did not answer" are different answers: the first
 * sends the visitor to the sign-in page, the second must not (signing in
 * again cannot help while the API is down, and the visitor would lose the
 * page they were on).
 *
 * - no access token, or the API says 401 / 403 → `signedOut`
 * - the API cannot be reached, or answers 429 / 5xx → `unavailable`
 */
export type ActorLookup =
  { kind: "ok"; actor: SessionActor } | { kind: "signedOut" } | { kind: "unavailable" };

export async function lookupActor(fetchImpl: typeof fetch = fetch): Promise<ActorLookup> {
  const accessToken = await getAccessToken();

  if (!accessToken) {
    return { kind: "signedOut" };
  }

  let response: Response;
  try {
    response = await fetchImpl(`${internalApiUrl()}${API_PREFIX}/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      cache: "no-store",
    });
  } catch {
    return { kind: "unavailable" };
  }

  if (response.status === 429 || response.status >= 500) {
    return { kind: "unavailable" };
  }
  if (!response.ok) {
    return { kind: "signedOut" };
  }

  // `GET /auth/me` answers `{ data: { user, permissions, siteIds } }`.
  let payload: {
    data?: {
      user?: {
        id: string;
        email: string | null;
        displayName: string | null;
        role: SessionActor["role"];
        scopeKind: SessionActor["scopeKind"];
      };
      permissions?: string[];
    };
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    return { kind: "unavailable" };
  }
  const user = payload.data?.user;

  if (!user) {
    return { kind: "signedOut" };
  }

  return {
    kind: "ok",
    actor: {
      userId: user.id,
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      scopeKind: user.scopeKind,
      permissions: payload.data?.permissions ?? [],
    },
  };
}

/** The signed-in actor, or `null` for "signed out" and "API down" alike. */
export async function loadActor(fetchImpl: typeof fetch = fetch): Promise<SessionActor | null> {
  const lookup = await lookupActor(fetchImpl);
  return lookup.kind === "ok" ? lookup.actor : null;
}

/** Does the browser hold a refresh token (so an expired session can be renewed)? */
export async function hasRefreshToken(): Promise<boolean> {
  const jar = await cookies();
  return Boolean(jar.get(REFRESH_TOKEN_COOKIE)?.value);
}

/** The API's base URL, as the Next.js server reaches it. */
export function internalApiUrl(): string {
  return (
    process.env["API_INTERNAL_URL"] ??
    process.env["NEXT_PUBLIC_API_URL"] ??
    "http://localhost:3001"
  ).replace(/\/$/, "");
}

// Signing in and out are server actions: see `./actions.ts`.
