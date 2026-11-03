import { Module } from "@nestjs/common";

import { PublicController } from "./public.controller.js";

/** Public site information for the poster and wall pages (ADR-014 §4). */
@Module({ controllers: [PublicController] })
export class PublicModule {}
