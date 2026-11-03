import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from "@nestjs/common";
import type { Request, Response } from "express";
import {
  LoginRequestSchema,
  LogoutRequestSchema,
  RefreshRequestSchema,
  type LoginRequest,
  type LoginResponse,
  type MeResponse,
  type RefreshResponse,
} from "@chlat/contracts";
import type { ZodType } from "zod";

import { ACTOR_HEADER, type ActorContext } from "../../common/auth/actor.js";
import {
  REFRESH_COOKIE,
  clearSessionCookies,
  parseCookies,
  setSessionCookies,
} from "../../common/auth/cookies.js";
import { Public } from "../../common/decorators/public.decorator.js";
import { SelfScoped } from "../../common/decorators/self-scoped.decorator.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import { AuthService, loginIdentifier } from "./auth.service.js";
import { LoginRateLimiter } from "./login-rate-limiter.js";
import { type ClientInfo, TokenService } from "./token.service.js";

/** A request after `JwtAuthGuard` has attached the actor. */
type AuthedRequest = Request & { [ACTOR_HEADER]?: ActorContext };

/**
 * The authentication routes, under `/api/v1/auth`.
 *
 * | Route | Who | Contract |
 * |---|---|---|
 * | `POST /auth/login` | anyone (public, rate-limited) | `loginRoute` |
 * | `POST /auth/refresh` | anyone holding a refresh token (public) | `refreshRoute` |
 * | `POST /auth/logout` | a signed-in actor (self-scoped) | `logoutRoute` |
 * | `GET /auth/me` | a signed-in actor (self-scoped) | `meRoute` |
 *
 * The controller only moves data between HTTP and `AuthService`: it reads the
 * body and the cookies, and writes the cookies. Every rule lives in the
 * service.
 */
@Controller("auth")
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly limiter: LoginRateLimiter,
  ) {}

  @Post("login")
  @Public()
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() rawBody: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<LoginResponse> {
    const body = parseBody(LoginRequestSchema, rawBody);
    const client = clientInfo(req);

    // AUTH-008: checked before the password, so a blocked caller gets no
    // Argon2 work out of the server either. The per-account counter is keyed
    // by the email or the Guard ID, whichever the caller used.
    const account = accountKey(body);
    const waitSeconds = this.limiter.hit(client.ip ?? "unknown", account);
    if (waitSeconds > 0) {
      res.setHeader("Retry-After", String(waitSeconds));
      throw new ApiException("RATE_LIMITED", "Too many sign-in attempts. Try again later.", {
        retryAfterSeconds: waitSeconds,
      });
    }

    const session = await this.auth.login(body, client);
    this.limiter.clearEmail(account);

    setSessionCookies(res, session.cookies);
    return session.body;
  }

  @Post("refresh")
  @Public()
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Body() rawBody: unknown,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RefreshResponse> {
    const body = parseBody(RefreshRequestSchema, rawBody ?? {});
    const token = TokenService.requireToken(body.refreshToken ?? refreshCookie(req));

    try {
      const session = await this.auth.refresh(token, clientInfo(req));
      setSessionCookies(res, session.cookies);
      return session.body;
    } catch (error) {
      // A refresh that fails leaves the browser holding dead cookies; clear
      // them so the web app falls back to the sign-in page cleanly.
      clearSessionCookies(res);
      throw error;
    }
  }

  @Post("logout")
  @SelfScoped()
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Body() rawBody: unknown,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    const body = parseBody(LogoutRequestSchema, rawBody ?? {});

    await this.auth.logout(
      requireActor(req),
      body.refreshToken ?? refreshCookie(req),
      clientInfo(req),
    );

    clearSessionCookies(res);
  }

  @Get("me")
  @SelfScoped()
  me(@Req() req: AuthedRequest): Promise<MeResponse> {
    return this.auth.me(requireActor(req));
  }
}

/** The rate limiter's per-account key: `email:…` or `guard:…`. */
function accountKey(body: LoginRequest): string {
  const identifier = loginIdentifier(body);
  return `${identifier.kind}:${identifier.value}`;
}

/** Validate a body against its contract schema (unknown keys are rejected). */
function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  return new ZodValidationPipe(schema).transform(body, { type: "body" });
}

/** The refresh token from the `chlat_rt` cookie, if the browser sent one. */
function refreshCookie(req: Request): string | undefined {
  return parseCookies(req.headers.cookie)[REFRESH_COOKIE];
}

/** The caller's IP and user agent, for the audit trail. */
function clientInfo(req: Request): ClientInfo {
  const userAgent = req.headers["user-agent"];
  return {
    ip: req.ip ?? null,
    userAgent: typeof userAgent === "string" ? userAgent : null,
  };
}

/** The actor `JwtAuthGuard` attached. A self-scoped route always has one. */
function requireActor(req: AuthedRequest): ActorContext {
  const actor = req[ACTOR_HEADER];
  if (!actor) {
    throw new ApiException("AUTH_UNAUTHENTICATED");
  }
  return actor;
}
