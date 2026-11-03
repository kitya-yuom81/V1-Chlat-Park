import { type CanActivate, type ExecutionContext, Injectable, type Type } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { PERMISSIONS, type PermissionKey } from "@chlat/contracts";

import { AuditService } from "../../modules/audit/audit.service.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { ACTOR_HEADER, type ActorContext } from "../auth/actor.js";
import { ScopeResolver } from "../authorization/scope-resolver.service.js";
import { IS_PUBLIC_KEY } from "../decorators/public.decorator.js";
import { REQUIRE_PERMISSIONS_KEY } from "../decorators/require-permissions.decorator.js";
import { ApiException } from "../errors/api-exception.js";

/** A UUID, any version. Checked before an id reaches a database query. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The parts of the request the target site can come from. */
interface ScopedRequest {
  method?: string;
  path?: string;
  params?: Record<string, string | undefined>;
  query?: Record<string, unknown>;
  body?: unknown;
  [ACTOR_HEADER]?: ActorContext;
}

/**
 * The site-scope guard — the fourth global guard (*where*).
 *
 * The full chain is:
 *
 * | Guard | Question | Failure |
 * |---|---|---|
 * | `JwtAuthGuard` | Who are you? | 401 |
 * | `PermissionsGuard` | May your role do this at all? | 403 `AUTHZ_PERMISSION_DENIED` |
 * | `ActiveSessionGuard` | Is your account still active? | 401 / 403 |
 * | **`SiteScopeGuard`** | **At this site?** | 403 `AUTHZ_SCOPE_DENIED` |
 *
 * It only acts on routes whose required permissions include a **site-scoped**
 * one (`site.*` in the catalogue). It finds the target site, in this order
 * (`rbac-design.md` §5.2):
 *
 * 1. the `:siteId` route parameter;
 * 2. the `:sessionId` route parameter — the session is loaded and its site used;
 * 3. `siteId` in the JSON body (`POST /parking-sessions`);
 * 4. `siteId` in the query string (`GET /parking-sessions?siteId=…`).
 *
 * No target site on a site-scoped route is a **deny**, never an allow: the
 * guard does not guess.
 *
 * This is the guard that stops Guard A at Site B, even though Guard A holds
 * `site.sessions.create` — the permission is valid, the place is not.
 */
@Injectable()
export class SiteScopeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly scope: ScopeResolver,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()] as Type[];

    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets) === true) {
      return true;
    }

    const required = this.reflector.getAllAndOverride<PermissionKey[]>(
      REQUIRE_PERMISSIONS_KEY,
      targets,
    );

    const siteScoped = (required ?? []).filter(
      (permission) => PERMISSIONS[permission].scopeKind === "site",
    );

    // A platform, self-scoped or public route has no site to check.
    if (siteScoped.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<ScopedRequest>();
    const actor = request[ACTOR_HEADER];

    if (!actor) {
      throw new ApiException("AUTH_UNAUTHENTICATED");
    }

    const siteId = await this.targetSite(request);

    if (!siteId) {
      await this.deny(actor, request, null, siteScoped, "no-target-site");
    } else if (!(await this.scope.isInScope(actor, siteId))) {
      await this.deny(actor, request, siteId, siteScoped, "site-not-in-scope");
    }

    return true;
  }

  /**
   * Find the site the request acts on.
   *
   * @returns the site id, or `null` when the request names no site.
   */
  private async targetSite(request: ScopedRequest): Promise<string | null> {
    const fromParam = request.params?.["siteId"];
    if (fromParam !== undefined) {
      return requireUuid(fromParam, "siteId");
    }

    const sessionId = request.params?.["sessionId"];
    if (sessionId !== undefined) {
      if (!UUID.test(sessionId)) {
        throw new ApiException("PARK_SESSION_NOT_FOUND");
      }
      const session = await this.prisma.parkingSession.findUnique({
        where: { id: sessionId },
        select: { siteId: true },
      });
      if (!session) {
        throw new ApiException("PARK_SESSION_NOT_FOUND");
      }
      return session.siteId;
    }

    const fromBody = readSiteId(request.body);
    if (fromBody !== undefined) {
      return requireUuid(fromBody, "siteId");
    }

    const fromQuery = readSiteId(request.query);
    if (fromQuery !== undefined) {
      return requireUuid(fromQuery, "siteId");
    }

    return null;
  }

  /** Record the denial (RBAC-013) and refuse the request. */
  private async deny(
    actor: ActorContext,
    request: ScopedRequest,
    siteId: string | null,
    required: PermissionKey[],
    reason: "no-target-site" | "site-not-in-scope",
  ): Promise<never> {
    await this.audit.writeSafely({
      action: "authz.scope_denied",
      entityType: "parking_site",
      entityId: siteId,
      siteId,
      actorUserId: actor.userId,
      metadata: {
        route: `${request.method ?? "?"} ${request.path ?? "?"}`,
        required,
        reason,
        role: actor.role,
      },
    });

    throw new ApiException("AUTHZ_SCOPE_DENIED", undefined, { siteId, reason });
  }
}

/** `siteId` from a body or a query object, if it is there. */
function readSiteId(source: unknown): unknown {
  if (typeof source !== "object" || source === null) {
    return undefined;
  }
  return (source as Record<string, unknown>)["siteId"];
}

/** A site id must be a UUID. A malformed one is a 400, not a scope question. */
function requireUuid(value: unknown, field: string): string {
  if (typeof value !== "string" || !UUID.test(value)) {
    throw new ApiException("VALIDATION_FAILED", undefined, [
      { path: field, code: "invalid_format", message: "Expected a UUID" },
    ]);
  }
  return value.toLowerCase();
}
