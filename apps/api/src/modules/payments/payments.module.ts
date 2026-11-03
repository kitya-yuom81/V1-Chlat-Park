import { Module } from "@nestjs/common";

import { PublicRateLimiter } from "../../common/rate-limit/public-rate-limiter.js";
import { GuestsModule } from "../guests/guests.module.js";
import { GuestPaymentsController } from "./guest-payments.controller.js";
import { MemberParkingService } from "./member-parking.service.js";
import { MemberPaymentsController } from "./member-payments.controller.js";
import { PaymentsService } from "./payments.service.js";
import { TestBankController } from "./test-bank.controller.js";

/**
 * The fee, KHQR payment and exit pass (ADR-014 §5), for members and guests,
 * and the test bank that plays the payment provider in the MVP.
 * `GuestsModule` lends the credential check.
 */
@Module({
  imports: [GuestsModule],
  controllers: [MemberPaymentsController, GuestPaymentsController, TestBankController],
  providers: [PaymentsService, MemberParkingService, PublicRateLimiter],
})
export class PaymentsModule {}
