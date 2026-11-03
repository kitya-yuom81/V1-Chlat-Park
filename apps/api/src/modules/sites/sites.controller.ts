import { Controller, Get, Req } from "@nestjs/common";
import type { ParkingSite } from "@chlat/contracts";
import type { Request } from "express";

import { ACTOR_HEADER, type ActorContext } from "../../common/auth/actor.js";
import { SelfScoped } from "../../common/decorators/self-scoped.decorator.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { SitesService } from "./sites.service.js";

/**
 * Site routes.
 *
 * | Route | Who | Contract |
 * |---|---|---|
 * | `GET /auth/me/sites` | a signed-in actor (self-scoped) | `mySitesRoute` |
 *
 * The platform-wide site routes (`GET /sites`, create, update, deactivate)
 * belong to the admin console and arrive on Day 8.
 */
@Controller()
export class SitesController {
  constructor(private readonly sites: SitesService) {}

  @Get("auth/me/sites")
  @SelfScoped()
  async mySites(
    @Req() req: Request & { [ACTOR_HEADER]?: ActorContext },
  ): Promise<{ data: ParkingSite[] }> {
    const actor = req[ACTOR_HEADER];
    if (!actor) {
      throw new ApiException("AUTH_UNAUTHENTICATED");
    }
    return { data: await this.sites.mySites(actor) };
  }
}
