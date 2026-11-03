import { Module } from "@nestjs/common";

import { PublicRateLimiter } from "../../common/rate-limit/public-rate-limiter.js";
import { GuestsController } from "./guests.controller.js";
import { GuestsService } from "./guests.service.js";

/** Guests (ADR-014 §4): parking without an account. */
@Module({
  controllers: [GuestsController],
  providers: [GuestsService, PublicRateLimiter],
  exports: [GuestsService],
})
export class GuestsModule {}
