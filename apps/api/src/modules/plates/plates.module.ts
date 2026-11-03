import { Global, Module } from "@nestjs/common";

import { PlateService } from "./plate.service.js";

/**
 * Plate normalization and digests, available to every module.
 *
 * Global because three features need the same answer for the same plate:
 * session creation (Day 6), the exit plate check (Day 7) and the adoption
 * analytics (Day 8). One service means one pepper and one rule.
 */
@Global()
@Module({
  providers: [PlateService],
  exports: [PlateService],
})
export class PlatesModule {}
