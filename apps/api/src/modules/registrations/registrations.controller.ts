import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from "@nestjs/common";
import {
  ApproveRegistrationRequestSchema,
  ListRegistrationsQuerySchema,
  RejectRegistrationRequestSchema,
  ScanRegistrationRequestSchema,
  SiteQuerySchema,
  type ApproveRegistrationRequest,
  type ListRegistrationsQuery,
  type RegistrationRequest,
  type RejectRegistrationRequest,
  type ScanRegistrationRequest,
  type SiteQuery,
} from "@chlat/contracts";
import type { Request, Response } from "express";

import { ACTOR_HEADER, type ActorContext } from "../../common/auth/actor.js";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import { requireActor } from "../members/members.controller.js";
import { RegistrationsService } from "./registrations.service.js";

/** A request after `JwtAuthGuard` has attached the actor. */
type AuthedRequest = Request & { [ACTOR_HEADER]?: ActorContext };

/**
 * The guard's registration review (ADR-014 §2), under `/api/v1/registrations`.
 *
 * | Route | Permission (at `siteId`) | Contract |
 * |---|---|---|
 * | `GET /registrations?siteId=…` | `site.riders.verify` | `listRegistrationsRoute` |
 * | `POST /registrations/scan` | `site.riders.verify` | `scanRegistrationRoute` |
 * | `GET /registrations/{id}?siteId=…` | `site.riders.verify` | `getRegistrationRoute` |
 * | `GET /registrations/{id}/photos/{kind}?siteId=…` | `site.riders.verify` | `getRegistrationPhotoRoute` |
 * | `POST /registrations/{id}/approve` | `site.riders.verify` | `approveRegistrationRoute` |
 * | `POST /registrations/{id}/reject` | `site.riders.verify` | `rejectRegistrationRoute` |
 *
 * Every route names the guard's site (query or body), so `SiteScopeGuard`
 * checks the guard is assigned to it before a handler runs.
 */
@Controller("registrations")
export class RegistrationsController {
  constructor(private readonly registrations: RegistrationsService) {}

  @Get()
  @RequirePermissions("site.riders.verify")
  list(
    @Query(new ZodValidationPipe(ListRegistrationsQuerySchema)) query: ListRegistrationsQuery,
  ): ReturnType<RegistrationsService["list"]> {
    return this.registrations.list(query);
  }

  @Post("scan")
  @RequirePermissions("site.riders.verify")
  @HttpCode(HttpStatus.OK)
  scan(
    @Body(new ZodValidationPipe(ScanRegistrationRequestSchema)) body: ScanRegistrationRequest,
  ): Promise<RegistrationRequest> {
    return this.registrations.scan(body.qrToken);
  }

  @Get(":registrationId")
  @RequirePermissions("site.riders.verify")
  get(
    @Param("registrationId", ParseUUIDPipe) registrationId: string,
    @Query(new ZodValidationPipe(SiteQuerySchema)) _query: SiteQuery,
  ): Promise<RegistrationRequest> {
    return this.registrations.get(registrationId);
  }

  /**
   * The photo itself, not JSON. `private, no-store`: no shared cache (a proxy,
   * the campus Wi-Fi) may keep a copy of someone's face.
   */
  @Get(":registrationId/photos/:kind")
  @RequirePermissions("site.riders.verify")
  async photo(
    @Param("registrationId", ParseUUIDPipe) registrationId: string,
    @Param("kind") kind: string,
    @Query(new ZodValidationPipe(SiteQuerySchema)) query: SiteQuery,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ): Promise<void> {
    if (kind !== "rider" && kind !== "motorcycle") {
      throw new ApiException("NOT_FOUND");
    }

    const photo = await this.registrations.photo(
      requireActor(req),
      query.siteId,
      registrationId,
      kind,
    );

    res.setHeader("Content-Type", photo.contentType);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.status(HttpStatus.OK).send(photo.bytes);
  }

  @Post(":registrationId/approve")
  @RequirePermissions("site.riders.verify")
  @HttpCode(HttpStatus.OK)
  approve(
    @Param("registrationId", ParseUUIDPipe) registrationId: string,
    @Body(new ZodValidationPipe(ApproveRegistrationRequestSchema)) body: ApproveRegistrationRequest,
    @Req() req: AuthedRequest,
  ): Promise<RegistrationRequest> {
    return this.registrations.approve(requireActor(req), registrationId, body);
  }

  @Post(":registrationId/reject")
  @RequirePermissions("site.riders.verify")
  @HttpCode(HttpStatus.OK)
  reject(
    @Param("registrationId", ParseUUIDPipe) registrationId: string,
    @Body(new ZodValidationPipe(RejectRegistrationRequestSchema)) body: RejectRegistrationRequest,
    @Req() req: AuthedRequest,
  ): Promise<RegistrationRequest> {
    return this.registrations.reject(requireActor(req), registrationId, body);
  }
}
