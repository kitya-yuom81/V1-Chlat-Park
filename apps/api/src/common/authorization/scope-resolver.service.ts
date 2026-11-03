import { Injectable } from "@nestjs/common";

import { PrismaService } from "../../prisma/prisma.service.js";
import type { ActorContext } from "../auth/actor.js";
import { ApiException } from "../errors/api-exception.js";

/**
 * The actor's site scope (`specs/architecture/rbac-design.md` §4).
 *
 * - `platform` — every site. A super admin. A wider scope, **not** a bypass:
 *   the permission check still runs first.
 * - `sites` — an explicit list: the sites the actor owns **plus** the sites
 *   they are assigned to (the union — one person can be both).
 */
export type ResolvedScope = { kind: "platform" } | { kind: "sites"; siteIds: ReadonlySet<string> };

/**
 * Answers *where* an actor may act.
 *
 * The permission guard answers *what* ("may a guard create a session?").
 * This service answers *where* ("at this site?"). Both must say yes —
 * a permission without a scope is meaningless, and so is a scope without a
 * permission.
 *
 * The scope is read from the database on every call, never from the token:
 * an assignment removed a minute ago must stop working a minute ago.
 */
@Injectable()
export class ScopeResolver {
  constructor(private readonly prisma: PrismaService) {}

  /** The actor's scope: `platform`, or the set of sites they own or are assigned to. */
  async resolve(actor: ActorContext): Promise<ResolvedScope> {
    if (actor.scopeKind === "platform") {
      return { kind: "platform" };
    }

    try {
      const [owned, assigned] = await Promise.all([
        actor.ownerProfileId
          ? this.prisma.parkingSite.findMany({
              where: { ownerId: actor.ownerProfileId, status: "active" },
              select: { id: true },
            })
          : Promise.resolve([]),
        actor.guardProfileId
          ? this.prisma.guardSiteAssignment.findMany({
              where: {
                guardId: actor.guardProfileId,
                status: "active",
                site: { status: "active" },
              },
              select: { siteId: true },
            })
          : Promise.resolve([]),
      ]);

      return {
        kind: "sites",
        siteIds: new Set([
          ...owned.map((site) => site.id),
          ...assigned.map((assignment) => assignment.siteId),
        ]),
      };
    } catch {
      // Fail closed: when the scope cannot be read, nothing is in scope.
      throw new ApiException("SERVICE_UNAVAILABLE");
    }
  }

  /** May the actor act at this site? */
  async isInScope(actor: ActorContext, siteId: string): Promise<boolean> {
    const scope = await this.resolve(actor);
    return scope.kind === "platform" || scope.siteIds.has(siteId);
  }

  /**
   * The site ids an actor may see, for filtering a list.
   *
   * `null` means "every site" (platform scope) — the caller must not add a
   * site filter. An empty array means "no site at all".
   */
  async siteFilter(actor: ActorContext): Promise<string[] | null> {
    const scope = await this.resolve(actor);
    return scope.kind === "platform" ? null : [...scope.siteIds];
  }
}
