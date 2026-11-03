import { type CanActivate, type ExecutionContext, Injectable } from "@nestjs/common";
import { Reflector } from "@nestjs/core";

import { PrismaService } from "../../prisma/prisma.service.js";
import { ACTOR_HEADER, type ActorContext } from "../auth/actor.js";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator.js";
import { ApiException } from "../errors/api-exception.js";

/**
 * The live-session guard — the third global guard.
 *
 * An access token is valid for 15 minutes, but a lot can happen in 15
 * minutes: the account can be suspended, a permission revoked, the user can
 * sign out. A signature check alone would keep honouring the token until it
 * expired. This guard asks the database, on every request:
 *
 * 1. Does the user still exist, and is the account `active`? (AUTH-010)
 *    A deactivated guard profile or a suspended owner business counts as
 *    suspended too.
 * 2. Is the token's `authzVersion` still the current one? If an admin changed
 *    the user's permissions or site assignments since the token was issued,
 *    the answer is `AUTH_TOKEN_STALE` — the web app refreshes and carries on
 *    with a token that reflects the new grants.
 * 3. Is the sign-in session still open? After a logout the session's refresh
 *    tokens are revoked, and every access token of that session stops working
 *    at once, not 15 minutes later.
 *
 * **Why it runs after the permission guard.** The order is
 * `JwtAuthGuard → PermissionsGuard → ActiveSessionGuard`. The deny-by-default
 * rule needs no database, so a route without permission metadata is refused
 * before a single query runs. Every *allow*, though, passes through here —
 * all three guards must say yes.
 */
@Injectable()
export class ActiveSessionGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic =
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
        context.getHandler(),
        context.getClass(),
      ]) === true;

    if (isPublic) {
      return true;
    }

    const actor = context.switchToHttp().getRequest<{ [ACTOR_HEADER]?: ActorContext }>()[
      ACTOR_HEADER
    ];

    if (!actor) {
      throw new ApiException("AUTH_UNAUTHENTICATED");
    }

    // A token that was not minted by a sign-in has no session to check.
    if (!actor.sessionId) {
      throw new ApiException("AUTH_TOKEN_INVALID", "The token does not belong to a session.");
    }

    const { user, openSession } = await this.load(actor);

    if (!user) {
      throw new ApiException("AUTH_UNAUTHENTICATED");
    }

    const suspended =
      user.status !== "active" ||
      user.guardProfile?.status === "deactivated" ||
      user.ownerProfile?.status === "suspended";

    if (suspended) {
      throw new ApiException("AUTH_ACCOUNT_SUSPENDED");
    }

    if (user.authzVersion !== actor.authzVersion) {
      throw new ApiException("AUTH_TOKEN_STALE");
    }

    if (!openSession) {
      throw new ApiException("AUTH_UNAUTHENTICATED", "The session has ended. Sign in again.");
    }

    return true;
  }

  /**
   * Load the user and the session in one round trip.
   *
   * A database failure is a 503, never a silent allow: the guard must not fall
   * back to trusting the token when it cannot check it (design.md §4).
   */
  private async load(actor: ActorContext) {
    try {
      const [user, openSession] = await Promise.all([
        this.prisma.user.findUnique({
          where: { id: actor.userId },
          select: {
            status: true,
            authzVersion: true,
            guardProfile: { select: { status: true } },
            ownerProfile: { select: { status: true } },
          },
        }),
        this.prisma.refreshToken.findFirst({
          where: {
            familyId: actor.sessionId ?? "",
            userId: actor.userId,
            revokedAt: null,
            expiresAt: { gt: new Date() },
          },
          select: { id: true },
        }),
      ]);

      return { user, openSession };
    } catch {
      throw new ApiException("SERVICE_UNAVAILABLE");
    }
  }
}
