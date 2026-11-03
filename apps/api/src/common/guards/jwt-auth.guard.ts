import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";

import { ACTOR_HEADER, type AccessTokenPayload, type ActorContext } from "../auth/actor.js";
import {
  ACCESS_COOKIE,
  CSRF_COOKIE,
  CSRF_HEADER,
  csrfTokenFor,
  parseCookies,
  safeEqual,
} from "../auth/cookies.js";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator.js";
import { ApiException } from "../errors/api-exception.js";

/** Methods that never change state, so they need no CSRF token. */
const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * The authentication guard.
 *
 * It answers *who is the caller*, never *what may they do* — that is the
 * permission guard's job. The two are separate on purpose: an
 * authentication failure (401) and an authorization failure (403) are
 * different answers, and a client needs to be able to tell them apart.
 *
 * The token is read from the `Authorization: Bearer` header first, then from
 * the `chlat_at` cookie the browser sends. A cookie is sent by the browser
 * automatically — even when another website triggers the request — so a
 * **cookie-authenticated mutation** must also carry the CSRF token in the
 * `X-CSRF-Token` header (AUTH-013). A Bearer token is never sent
 * automatically, so it needs no CSRF token.
 *
 * This guard is stateless: it checks the token's signature and expiry only.
 * Whether the account is still active is checked against the database by
 * `ActiveSessionGuard`, which runs after the permission guard.
 *
 * The guard is registered globally (`APP_GUARD`) and honours `@Public()`:
 * a public route is passed through untouched.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const handler = context.getHandler();
    const controller = context.getClass();

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [handler, controller]) === true) {
      return true;
    }

    const request = context.switchToHttp().getRequest<{
      method: string;
      headers: Record<string, string | string[] | undefined>;
      [ACTOR_HEADER]?: ActorContext;
    }>();

    const cookies = parseCookies(request.headers["cookie"]);
    const bearer = extractBearerToken(request.headers);
    const token = bearer ?? cookies[ACCESS_COOKIE];

    if (!token) {
      throw new ApiException("AUTH_TOKEN_MISSING");
    }

    let payload: AccessTokenPayload;
    try {
      payload = await this.jwtService.verifyAsync<AccessTokenPayload>(token);
    } catch (error) {
      throw new ApiException(isTokenExpired(error) ? "AUTH_TOKEN_EXPIRED" : "AUTH_TOKEN_INVALID");
    }

    if (payload.type !== "access") {
      throw new ApiException("AUTH_TOKEN_INVALID", "Only an access token is accepted.");
    }

    // The CSRF check: only for a cookie-authenticated, state-changing request.
    const fromCookie = bearer === undefined;
    if (fromCookie && !SAFE_METHODS.has(request.method.toUpperCase())) {
      assertCsrf(request.headers, cookies, payload.sid);
    }

    const actor: ActorContext = {
      userId: payload.sub,
      role: payload.role,
      scopeKind: payload.scopeKind,
      ownerProfileId: payload.ownerProfileId ?? null,
      guardProfileId: payload.guardProfileId ?? null,
      authzVersion: payload.authzVersion ?? 0,
      sessionId: payload.sid ?? null,
    };

    request[ACTOR_HEADER] = actor;

    return true;
  }
}

/**
 * The double-submit CSRF check (AUTH-013).
 *
 * The header must equal the cookie (proof the page could read this site's
 * cookies), and both must equal the token derived from the session id in the
 * access token (proof the CSRF token belongs to *this* session).
 *
 * @internal
 */
function assertCsrf(
  headers: Record<string, string | string[] | undefined>,
  cookies: Record<string, string>,
  sessionId: string | undefined,
): void {
  const raw = headers[CSRF_HEADER];
  const header = Array.isArray(raw) ? raw[0] : raw;
  const cookie = cookies[CSRF_COOKIE];

  if (!header || !cookie || !sessionId) {
    throw new ApiException("AUTH_CSRF_INVALID");
  }

  if (!safeEqual(header, cookie) || !safeEqual(header, csrfTokenFor(sessionId))) {
    throw new ApiException("AUTH_CSRF_INVALID");
  }
}

/**
 * Read the bearer token from the `Authorization` header.
 *
 * @internal
 */
function extractBearerToken(
  headers: Record<string, string | string[] | undefined>,
): string | undefined {
  const header = headers["authorization"] ?? headers["Authorization"];
  const value = Array.isArray(header) ? header[0] : header;

  if (!value) {
    return undefined;
  }

  const [scheme, token] = value.split(" ");

  if (!token || !scheme || scheme.toLowerCase() !== "bearer") {
    return undefined;
  }

  return token.trim() || undefined;
}

/**
 * Was the token rejected because it had expired?
 *
 * @internal
 */
function isTokenExpired(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error as { name?: string }).name === "TokenExpiredError"
  );
}
