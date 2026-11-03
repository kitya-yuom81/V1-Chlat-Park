import { Module } from "@nestjs/common";

import { PublicRateLimiter } from "../../common/rate-limit/public-rate-limiter.js";
import { AuthModule } from "../auth/auth.module.js";
import { DeviceLinksService } from "./device-links.service.js";
import { GuardDeviceLinksController } from "./guard-device-links.controller.js";
import { MembersController } from "./members.controller.js";
import { MembersService } from "./members.service.js";
import { PhotoStorageService } from "./photo-storage.service.js";
import { SmartPassService } from "./smartpass.service.js";

/**
 * Members (ADR-014): registration, the member's own account, and signing in
 * on a new phone through a guard.
 *
 * `AuthModule` provides `AuthService.startSession`, the one place sessions
 * are minted, so a registration and an approved phone sign in exactly the
 * way a password sign-in does.
 *
 * Also the member's SmartPass (Day 10): showing it, and "Change QR".
 */
@Module({
  imports: [AuthModule],
  controllers: [MembersController, GuardDeviceLinksController],
  providers: [
    MembersService,
    DeviceLinksService,
    PhotoStorageService,
    SmartPassService,
    PublicRateLimiter,
  ],
  // The guard's registration review shows the photos, and the gate checks
  // SmartPasses (Day 10).
  exports: [PhotoStorageService, SmartPassService],
})
export class MembersModule {}
