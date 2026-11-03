import { Injectable } from "@nestjs/common";
import type { ParkingSite } from "@chlat/contracts";

import type { ActorContext } from "../../common/auth/actor.js";
import { ScopeResolver } from "../../common/authorization/scope-resolver.service.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { SITE_SELECT, toParkingSite } from "./site.mapper.js";

/** Reading parking sites. */
@Injectable()
export class SitesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scope: ScopeResolver,
  ) {}

  /**
   * `GET /auth/me/sites` — the sites the actor may act within.
   *
   * It uses the same `ScopeResolver` as the site-scope guard, so the picker
   * can never offer a site the guard would then refuse. A super admin's
   * scope is the whole platform; they list sites through `GET /sites`
   * (Day 8), so their picker list is empty.
   */
  async mySites(actor: ActorContext): Promise<ParkingSite[]> {
    const siteIds = await this.scope.siteFilter(actor);

    if (siteIds === null || siteIds.length === 0) {
      return [];
    }

    const rows = await this.prisma.parkingSite.findMany({
      where: { id: { in: siteIds }, status: "active" },
      select: SITE_SELECT,
      orderBy: { createdAt: "asc" },
    });

    return rows.map(toParkingSite);
  }
}
