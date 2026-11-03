import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from "@nestjs/common";
import {
  ApproveDeviceLinkRequestSchema,
  ScanDeviceLinkRequestSchema,
  type ApproveDeviceLinkRequest,
  type DeviceLinkPreview,
  type ScanDeviceLinkRequest,
} from "@chlat/contracts";
import type { Request } from "express";

import { ACTOR_HEADER, type ActorContext } from "../../common/auth/actor.js";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import { DeviceLinksService } from "./device-links.service.js";
import { requireActor } from "./members.controller.js";

/** A request after `JwtAuthGuard` has attached the actor. */
type AuthedRequest = Request & { [ACTOR_HEADER]?: ActorContext };

/**
 * The guard's side of "Sign in on this phone" (ADR-014 §1), under
 * `/api/v1/guard/device-links`.
 *
 * | Route | Permission (at `siteId`) | Contract |
 * |---|---|---|
 * | `POST /guard/device-links/scan` | `site.riders.verify` | `scanDeviceLinkRoute` |
 * | `POST /guard/device-links/{id}/approve` | `site.riders.verify` | `approveDeviceLinkRoute` |
 *
 * `siteId` is in the body, so `SiteScopeGuard` checks the guard is assigned
 * to that site before either handler runs.
 */
@Controller("guard/device-links")
export class GuardDeviceLinksController {
  constructor(private readonly deviceLinks: DeviceLinksService) {}

  @Post("scan")
  @RequirePermissions("site.riders.verify")
  @HttpCode(HttpStatus.OK)
  scan(
    @Body(new ZodValidationPipe(ScanDeviceLinkRequestSchema)) body: ScanDeviceLinkRequest,
  ): Promise<DeviceLinkPreview> {
    return this.deviceLinks.scan(body.qrToken);
  }

  @Post(":deviceLinkId/approve")
  @RequirePermissions("site.riders.verify")
  @HttpCode(HttpStatus.NO_CONTENT)
  async approve(
    @Param("deviceLinkId", ParseUUIDPipe) deviceLinkId: string,
    @Body(new ZodValidationPipe(ApproveDeviceLinkRequestSchema)) body: ApproveDeviceLinkRequest,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    await this.deviceLinks.approve(requireActor(req), deviceLinkId, body);
  }
}
