import { Module } from "@nestjs/common";

import { SitesController } from "./sites.controller.js";
import { SitesService } from "./sites.service.js";

/** Parking sites: the guard's site picker today, the admin site routes on Day 8. */
@Module({
  controllers: [SitesController],
  providers: [SitesService],
  exports: [SitesService],
})
export class SitesModule {}
