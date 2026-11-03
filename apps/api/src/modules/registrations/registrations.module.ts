import { Module } from "@nestjs/common";

import { MembersModule } from "../members/members.module.js";
import { RegistrationsController } from "./registrations.controller.js";
import { RegistrationsService } from "./registrations.service.js";

/**
 * The guard's registration review (ADR-014 §2). `MembersModule` lends the
 * photo storage, so the review reads the photos from the one place they are
 * kept.
 */
@Module({
  imports: [MembersModule],
  controllers: [RegistrationsController],
  providers: [RegistrationsService],
})
export class RegistrationsModule {}
