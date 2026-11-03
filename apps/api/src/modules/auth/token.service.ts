import { createHash, randomBytes, randomUUID } from "node:crypto";

import { Injectable } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Role } from "@chlat/contracts";

import type { AccessTokenPayload } from "../../common/auth/actor.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { getEnv } from "../../config/env.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";

/**
 * The longest a sign-in session may last, per role (AUTH-012).
 *
 * The session is the refresh-token family: rotating the refresh token never
 * extends it. A guard signs in at the start of a 12-hour shift and has to
 * sign in again after it, however often the app refreshes in between. The
 * server enforces this — nothing the client sends can change it.
 */
const SESSION_CAP_MS: Record<Role, number> = {
  super_admin: 4 * 60 * 60 * 1000,
  owner: 8 * 60 * 60 * 1000,
  guard: 12 * 60 * 60 * 1000,
  // A member is handled by `MEMBER_IDLE_MS` instead (see below).
  user: Number.POSITIVE_INFINITY,
};

/**
 * A member's browser stays signed in (ADR-014 §1): members have no password
 * to sign in again with. Their session is **sliding** — every refresh moves
 * the end 30 days ahead — so it lasts as long as the browser keeps being
 * used, and ends after 30 days of not being used at all. Staff sessions are
 * absolute (`SESSION_CAP_MS`) and never slide.
 */
export const MEMBER_IDLE_MS = 30 * 24 * 60 * 60 * 1000;

/** The user fields a token is built from. */
export interface TokenSubject {
  id: string;
  role: Role;
  scopeKind: AccessTokenPayload["scopeKind"];
  authzVersion: number;
  ownerProfile: { id: string } | null;
  guardProfile: { id: string } | null;
}

/** Where a sign-in came from. Stored on the refresh token for the audit trail. */
export interface ClientInfo {
  ip: string | null;
  userAgent: string | null;
}

/** A freshly minted refresh token. The plaintext leaves the server once. */
export interface IssuedRefreshToken {
  token: string;
  familyId: string;
  expiresAt: Date;
}

/** What a refresh-token lookup found. */
export type RefreshLookup =
  | { kind: "ok"; row: RefreshTokenRow }
  | { kind: "unknown" }
  | { kind: "expired"; row: RefreshTokenRow }
  | { kind: "replayed"; row: RefreshTokenRow }
  | { kind: "revoked"; row: RefreshTokenRow };

/** The refresh-token columns the auth flow reads. */
export interface RefreshTokenRow {
  id: string;
  userId: string;
  familyId: string;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
}

/** Why a refresh token was revoked. Stored in `refresh_tokens.revokedReason`. */
export type RevokeReason =
  "rotated" | "logout" | "reuse_detected" | "account_inactive" | "device_replaced";

/**
 * Mints and checks tokens.
 *
 * - **Access token** — a short JWT (15 min). Stateless: verifying it needs no
 *   database. It names the session (`sid`) so a logout can end it early.
 * - **Refresh token** — 32 random bytes. Only its SHA-256 hash is stored, so
 *   a database leak does not leak usable tokens. It is single-use: every
 *   refresh revokes it and issues a new one in the same family.
 */
@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  /** The access token's lifetime in seconds, from `JWT_ACCESS_TTL`. */
  get accessTtlSeconds(): number {
    return durationToSeconds(getEnv().JWT_ACCESS_TTL);
  }

  /** Sign an access token for a user and a session. */
  signAccessToken(user: TokenSubject, sessionId: string): Promise<string> {
    const payload: AccessTokenPayload = {
      sub: user.id,
      type: "access",
      role: user.role,
      scopeKind: user.scopeKind,
      ownerProfileId: user.ownerProfile?.id ?? null,
      guardProfileId: user.guardProfile?.id ?? null,
      authzVersion: user.authzVersion,
      sid: sessionId,
    };

    return this.jwt.signAsync(payload, { expiresIn: this.accessTtlSeconds });
  }

  /**
   * When a new session for this role must end: the earlier of
   * `JWT_REFRESH_TTL` and the role's cap.
   */
  sessionExpiry(role: Role, now = new Date()): Date {
    if (role === "user") {
      return new Date(now.getTime() + MEMBER_IDLE_MS);
    }
    const ttlMs = durationToSeconds(getEnv().JWT_REFRESH_TTL) * 1000;
    const capMs = Math.min(ttlMs, SESSION_CAP_MS[role]);
    return new Date(now.getTime() + capMs);
  }

  /**
   * When a refreshed session ends. Staff keep the original end (the role cap
   * is absolute); a member's session slides 30 days ahead (ADR-014 §1).
   */
  refreshedExpiry(role: Role, currentEnd: Date, now = new Date()): Date {
    return role === "user" ? this.sessionExpiry("user", now) : currentEnd;
  }

  /**
   * Store a new refresh token and return its plaintext.
   *
   * @param familyId  the session id. A new sign-in passes a fresh one; a
   *                  rotation passes the old token's family.
   * @param expiresAt the session's end. A rotation passes the old token's
   *                  `expiresAt`, which is what makes the role cap absolute.
   */
  async issueRefreshToken(
    userId: string,
    familyId: string,
    expiresAt: Date,
    client: ClientInfo,
    tx?: Prisma.TransactionClient,
  ): Promise<IssuedRefreshToken> {
    const token = randomBytes(32).toString("base64url");

    await (tx ?? this.prisma).refreshToken.create({
      data: {
        userId,
        familyId,
        tokenHash: hashToken(token),
        expiresAt,
        ip: client.ip,
        userAgent: client.userAgent?.slice(0, 500) ?? null,
      },
    });

    return { token, familyId, expiresAt };
  }

  /** A fresh session id. */
  newSessionId(): string {
    return randomUUID();
  }

  /** Find a refresh token by its plaintext and say what state it is in. */
  async lookupRefreshToken(token: string): Promise<RefreshLookup> {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(token) },
      select: {
        id: true,
        userId: true,
        familyId: true,
        expiresAt: true,
        revokedAt: true,
        revokedReason: true,
      },
    });

    if (!row) return { kind: "unknown" };
    // A token that was already rotated is being presented again: either the
    // client has a bug, or somebody stole it. Either way, end the session.
    if (row.revokedAt && row.revokedReason === "rotated") return { kind: "replayed", row };
    if (row.revokedAt) return { kind: "revoked", row };
    if (row.expiresAt.getTime() <= Date.now()) return { kind: "expired", row };
    return { kind: "ok", row };
  }

  /**
   * Mark one token as rotated — **only if it is still live**.
   *
   * Returns `false` when another request rotated it first (two tabs
   * refreshing at the same moment). The caller treats that as a replay.
   */
  async markRotated(tokenId: string, tx: Prisma.TransactionClient): Promise<boolean> {
    const result = await tx.refreshToken.updateMany({
      where: { id: tokenId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: "rotated" },
    });
    return result.count === 1;
  }

  /** Revoke every live token of a session. */
  async revokeFamily(familyId: string, reason: RevokeReason): Promise<number> {
    const result = await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return result.count;
  }

  /** Revoke every live token of a user — every session, every device. */
  async revokeAllForUser(userId: string, reason: RevokeReason): Promise<number> {
    const result = await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return result.count;
  }

  /** Throw when a refresh token is missing. */
  static requireToken(token: string | undefined): string {
    if (!token) {
      throw new ApiException("AUTH_TOKEN_MISSING", "No refresh token was presented.");
    }
    return token;
  }
}

/** The SHA-256 of a token, hex-encoded. What `refresh_tokens.tokenHash` holds. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** `15m` → 900. The format is already validated by the env schema. */
export function durationToSeconds(duration: string): number {
  const match = /^(\d+)([smhd])$/.exec(duration.trim());
  if (!match) {
    throw new Error(`Invalid duration: ${duration}`);
  }
  const value = Number(match[1]);
  const unit = { s: 1, m: 60, h: 3600, d: 86_400 }[match[2] as "s" | "m" | "h" | "d"];
  return value * unit;
}
