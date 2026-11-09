import { Module } from "@nestjs/common";

import { MembersModule } from "../members/members.module.js";
import { PaymentsModule } from "../payments/payments.module.js";
import { GateController } from "./gate.controller.js";
import { GateService } from "./gate.service.js";

/**
 * The gate's scans (ADR-014). `MembersModule` lends the SmartPass check,
 * `PaymentsModule` the exit pass recorded when a rider's QR is scanned out.
 */
@Module({
  imports: [MembersModule, PaymentsModule],
  controllers: [GateController],
  providers: [GateService],
})
export class GateModule {}
