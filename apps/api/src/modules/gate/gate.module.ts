import { Module } from "@nestjs/common";

import { MembersModule } from "../members/members.module.js";
import { GateController } from "./gate.controller.js";
import { GateService } from "./gate.service.js";

/** The gate's scans (ADR-014). `MembersModule` lends the SmartPass check. */
@Module({
  imports: [MembersModule],
  controllers: [GateController],
  providers: [GateService],
})
export class GateModule {}
