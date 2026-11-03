import { Injectable } from "@nestjs/common";
import type {
  LoginRequest,
  LoginResponse,
  MeResponse,
  RefreshResponse,
  Role,
  ScopeKind,
} from "@chlat/contracts";

import type { ActorContext } from "../../common/auth/actor.js";
import { csrfTokenFor } from "../../common/auth/cookies.js";
import { AuthorizationService } from "../../common/authorization/authorization.service.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { AuditService } from "../audit/audit.service.js";
import { PasswordService } from "./password.service.js";
import { type ClientInfo, type TokenSubject, TokenService } from "./token.service.js";

/** Everything a sign-in or a refresh hands back to the controller. */
export interface IssuedSession<TBody> {
  /** The JSON body, shaped by the contract. */
  body: TBody;
  /** The values the controller puts in cookies. */
  cookies: {
    accessToken: string;
    accessMaxAgeSeconds: number;
    refreshToken: string;
    refreshExpiresAt: Date;
    csrfToken: string;
  };
}

/** The user columns the auth flow needs. Never `passwordHash` in a response. */
const USER_SELECT = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  scopeKind: true,
  status: true,
  authzVersion: true,
  passwordHash: true,
  ownerProfile: { select: { id: true, status: true } },
  guardProfile: { select: { id: true, status: true } },
} as const;

/**
 * Sign-in, refresh, sign-out and "who am I".
 *
 * See `specs/features/authentication/` — the requirement ids (AUTH-0xx) are
 * noted where each rule is enforced.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    private readonly authorization: AuthorizationService,
  ) {}

  /**
   * `POST /auth/login` — with an email, or with a guard's Guard ID
   * (`GRD-0194`, ADR-014 §1).
   *
   * The order of the checks matters:
   *
   * 1. Unknown email or Guard ID → a dummy verify, then the generic 401
   *    (AUTH-007).
   * 2. Wrong password → the same generic 401.
   * 3. Only **after** the password is proven right may the answer say the
   *    account is suspended. Saying it earlier would tell a stranger that the
   *    account exists.
   *
   * A member has no password, so a member can never sign in here.
   */
  async login(input: LoginRequest, client: ClientInfo): Promise<IssuedSession<LoginResponse>> {
    const identifier = loginIdentifier(input);

    const user =
      identifier.kind === "email"
        ? await this.prisma.user.findUnique({
            where: { email: identifier.value },
            select: USER_SELECT,
          })
        : ((
            await this.prisma.securityGuard.findUnique({
              where: { guardCode: identifier.value },
              select: { user: { select: USER_SELECT } },
            })
          )?.user ?? null);

    if (!user?.passwordHash) {
      await this.passwords.verifyDummy(input.password);
      await this.recordFailedLogin(identifier, "unknown_account", client, null);
      throw new ApiException("AUTH_INVALID_CREDENTIALS");
    }

    const passwordOk = await this.passwords.verify(user.passwordHash, input.password);
    if (!passwordOk) {
      await this.recordFailedLogin(identifier, "wrong_password", client, user.id);
      throw new ApiException("AUTH_INVALID_CREDENTIALS");
    }

    // `pending` accounts have not been set up yet: to a caller they look
    // exactly like a wrong password (AUTH-001).
    if (user.status === "pending") {
      await this.recordFailedLogin(identifier, "account_pending", client, user.id);
      throw new ApiException("AUTH_INVALID_CREDENTIALS");
    }

    if (isSuspended(user)) {
      await this.recordFailedLogin(identifier, "account_suspended", client, user.id);
      throw new ApiException("AUTH_ACCOUNT_SUSPENDED");
    }

    return this.startSession(user.id, client, { action: "auth.login", via: identifier.kind });
  }

  /**
   * Open a new sign-in session for a user whose identity is already proven:
   * by a password (`login`), by a new registration, or by a guard approving
   * a new phone (ADR-014 §1). The one place sessions are minted.
   *
   * A brand-new session id every time (design.md §5: session fixation), the
   * role's session length, the refresh token, the access token, and the
   * AUTH-006 audit row (the actor, the site scope, the user agent, the IP).
   */
  async startSession(
    userId: string,
    client: ClientInfo,
    reason: { action: string; via: string },
  ): Promise<IssuedSession<LoginResponse>> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: USER_SELECT });
    if (!user || user.status !== "active" || isSuspended(user)) {
      throw new ApiException("AUTH_ACCOUNT_SUSPENDED");
    }

    const sessionId = this.tokens.newSessionId();
    const expiresAt = this.tokens.sessionExpiry(user.role);

    const refresh = await this.tokens.issueRefreshToken(user.id, sessionId, expiresAt, client);
    const accessToken = await this.tokens.signAccessToken(toSubject(user), sessionId);
    const siteIds = await this.siteIdsFor(user.role, user.ownerProfile?.id, user.guardProfile?.id);

    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });

    await this.audit.write({
      action: reason.action,
      entityType: "user",
      entityId: user.id,
      actorUserId: user.id,
      metadata: {
        sessionId,
        role: user.role,
        via: reason.via,
        siteIds,
        ip: client.ip,
        userAgent: client.userAgent,
        sessionExpiresAt: expiresAt.toISOString(),
      },
    });

    return {
      body: {
        accessToken,
        refreshToken: refresh.token,
        expiresIn: this.tokens.accessTtlSeconds,
        user: {
          id: user.id,
          email: user.email,
          displayName: user.displayName,
          role: user.role,
          scopeKind: user.scopeKind,
        },
      },
      cookies: this.cookiesFor(accessToken, refresh.token, expiresAt, sessionId),
    };
  }

  /**
   * `POST /auth/refresh` — rotate the refresh token (AUTH-005).
   *
   * The old token is marked `rotated` and a new one is issued **in the same
   * family, with the same end time**. Presenting a `rotated` token again is a
   * replay: the whole family is revoked and the user must sign in again.
   */
  async refresh(token: string, client: ClientInfo): Promise<IssuedSession<RefreshResponse>> {
    const lookup = await this.tokens.lookupRefreshToken(token);

    switch (lookup.kind) {
      case "unknown":
      case "revoked":
        throw new ApiException("AUTH_TOKEN_INVALID", "The refresh token is not valid.");
      case "expired":
        throw new ApiException("AUTH_TOKEN_EXPIRED", "The session has ended. Sign in again.");
      case "replayed":
        await this.handleReplay(lookup.row.familyId, lookup.row.userId, client);
        throw new ApiException("AUTH_REFRESH_REPLAYED");
      case "ok":
        break;
    }

    const old = lookup.row;
    const user = await this.prisma.user.findUnique({
      where: { id: old.userId },
      select: USER_SELECT,
    });

    // AUTH-010: a suspended account loses every session, not just this one.
    if (!user || user.status !== "active" || isSuspended(user)) {
      await this.tokens.revokeAllForUser(old.userId, "account_inactive");
      throw new ApiException("AUTH_ACCOUNT_SUSPENDED");
    }

    // Staff keep the session's original end; a member's slides (ADR-014 §1).
    const expiresAt = this.tokens.refreshedExpiry(user.role, old.expiresAt);

    const next = await this.prisma.$transaction(async (tx) => {
      const rotated = await this.tokens.markRotated(old.id, tx);
      if (!rotated) return null;
      return this.tokens.issueRefreshToken(user.id, old.familyId, expiresAt, client, tx);
    });

    // Another request rotated this token a moment ago: treat it as a replay.
    if (!next) {
      await this.handleReplay(old.familyId, old.userId, client);
      throw new ApiException("AUTH_REFRESH_REPLAYED");
    }

    // The new access token carries the *current* authzVersion, which is how a
    // client recovers from `AUTH_TOKEN_STALE`.
    const accessToken = await this.tokens.signAccessToken(toSubject(user), old.familyId);

    return {
      body: {
        accessToken,
        refreshToken: next.token,
        expiresIn: this.tokens.accessTtlSeconds,
      },
      cookies: this.cookiesFor(accessToken, next.token, next.expiresAt, old.familyId),
    };
  }

  /**
   * `POST /auth/logout` (AUTH-009).
   *
   * Ends the caller's session: every refresh token of the family is revoked,
   * which also stops every access token that names the session (see
   * `ActiveSessionGuard`). A refresh token in the body or cookie is revoked
   * too, but only when it belongs to the caller.
   */
  async logout(actor: ActorContext, presentedToken: string | undefined, client: ClientInfo) {
    let revoked = 0;

    if (actor.sessionId) {
      revoked += await this.tokens.revokeFamily(actor.sessionId, "logout");
    }

    if (presentedToken) {
      const lookup = await this.tokens.lookupRefreshToken(presentedToken);
      if (lookup.kind !== "unknown" && lookup.row.userId === actor.userId) {
        revoked += await this.tokens.revokeFamily(lookup.row.familyId, "logout");
      }
    }

    await this.audit.write({
      action: "auth.logout",
      entityType: "user",
      entityId: actor.userId,
      actorUserId: actor.userId,
      metadata: {
        sessionId: actor.sessionId,
        revokedTokens: revoked,
        ip: client.ip,
        userAgent: client.userAgent,
      },
    });
  }

  /** `GET /auth/me` — the actor, the effective permissions, the sites. */
  async me(actor: ActorContext): Promise<MeResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.userId },
      select: USER_SELECT,
    });

    if (!user) {
      throw new ApiException("AUTH_UNAUTHENTICATED");
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
        scopeKind: user.scopeKind,
      },
      permissions: [...this.authorization.effectivePermissions(actor)].sort(),
      siteIds: await this.siteIdsFor(user.role, user.ownerProfile?.id, user.guardProfile?.id),
    };
  }

  /**
   * The sites an actor may act within.
   *
   * - a **guard** — the active sites they hold an active assignment at;
   * - an **owner** — the active sites their business owns;
   * - a **super admin** — none listed: `scopeKind = platform` already means
   *   "every site", and the admin console asks for sites page by page.
   */
  private async siteIdsFor(
    role: Role,
    ownerProfileId: string | undefined,
    guardProfileId: string | undefined,
  ): Promise<string[]> {
    if (role === "guard" && guardProfileId) {
      const assignments = await this.prisma.guardSiteAssignment.findMany({
        where: { guardId: guardProfileId, status: "active", site: { status: "active" } },
        select: { siteId: true },
        orderBy: { createdAt: "asc" },
      });
      return assignments.map((assignment) => assignment.siteId);
    }

    if (role === "owner" && ownerProfileId) {
      const sites = await this.prisma.parkingSite.findMany({
        where: { ownerId: ownerProfileId, status: "active" },
        select: { id: true },
        orderBy: { createdAt: "asc" },
      });
      return sites.map((site) => site.id);
    }

    return [];
  }

  /**
   * A rotated refresh token came back. Revoke the whole session and leave a
   * security trail (design.md §6: `auth.token_reuse_detected`).
   */
  private async handleReplay(familyId: string, userId: string, client: ClientInfo) {
    const revoked = await this.tokens.revokeFamily(familyId, "reuse_detected");

    await this.audit.writeSafely({
      action: "auth.token_reuse_detected",
      entityType: "user",
      entityId: userId,
      actorUserId: userId,
      metadata: {
        sessionId: familyId,
        revokedTokens: revoked,
        ip: client.ip,
        userAgent: client.userAgent,
      },
    });
  }

  /**
   * An `auth.login_failed` row. The email or Guard ID is stored as a hint only
   * (`g***@chlatpark.local`, `GRD-01**`), never in full: the row must not
   * become a list of which accounts people tried.
   */
  private async recordFailedLogin(
    identifier: LoginIdentifier,
    reason: "unknown_account" | "wrong_password" | "account_pending" | "account_suspended",
    client: ClientInfo,
    userId: string | null,
  ) {
    await this.audit.writeSafely({
      action: "auth.login_failed",
      entityType: "user",
      entityId: userId,
      actorUserId: null,
      metadata: {
        via: identifier.kind,
        identifierHint:
          identifier.kind === "email"
            ? redactEmail(identifier.value)
            : redactGuardId(identifier.value),
        reason,
        ip: client.ip,
        userAgent: client.userAgent,
      },
    });
  }

  /** The cookie values for a session. */
  private cookiesFor(
    accessToken: string,
    refreshToken: string,
    expiresAt: Date,
    sessionId: string,
  ) {
    return {
      accessToken,
      accessMaxAgeSeconds: this.tokens.accessTtlSeconds,
      refreshToken,
      refreshExpiresAt: expiresAt,
      csrfToken: csrfTokenFor(sessionId),
    };
  }
}

/** The user shape `USER_SELECT` returns. */
type AuthUser = {
  id: string;
  role: Role;
  scopeKind: ScopeKind;
  status: string;
  authzVersion: number;
  ownerProfile: { id: string; status: string } | null;
  guardProfile: { id: string; status: string } | null;
};

/** A suspended account — or a deactivated guard, or a suspended business. */
function isSuspended(user: AuthUser): boolean {
  return (
    user.status === "suspended" ||
    user.guardProfile?.status === "deactivated" ||
    user.ownerProfile?.status === "suspended"
  );
}

/** The fields the token service builds a token from. */
function toSubject(user: AuthUser): TokenSubject {
  return {
    id: user.id,
    role: user.role,
    scopeKind: user.scopeKind,
    authzVersion: user.authzVersion,
    ownerProfile: user.ownerProfile ? { id: user.ownerProfile.id } : null,
    guardProfile: user.guardProfile ? { id: user.guardProfile.id } : null,
  };
}

/** How a login names the account: an email, or a guard's Guard ID. */
export type LoginIdentifier = { kind: "email"; value: string } | { kind: "guardId"; value: string };

/**
 * The account a login names. The contract guarantees exactly one of `email`
 * and `guardId`; both are already normalized (lower-case email, upper-case
 * Guard ID).
 */
export function loginIdentifier(input: LoginRequest): LoginIdentifier {
  if (input.guardId !== undefined) {
    return { kind: "guardId", value: input.guardId };
  }
  return { kind: "email", value: (input.email ?? "").trim().toLowerCase() };
}

/** `GRD-0194` → `GRD-01**`. */
export function redactGuardId(guardId: string): string {
  return guardId.length > 2 ? `${guardId.slice(0, -2)}**` : "**";
}

/** `guard@chlatpark.local` → `g***@chlatpark.local`. */
export function redactEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "***";
  return `${email[0]}***${email.slice(at)}`;
}
