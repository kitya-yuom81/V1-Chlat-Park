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
} from "@nestjs/common";
import {
  ApproveExitRequestSchema,
  ConfirmGuestEntryRequestSchema,
  GateScanRequestSchema,
  GateListQuerySchema,
  GateTodayQuerySchema,
  type ApproveExitRequest,
  type ConfirmGuestEntryRequest,
  type EntryScanResult,
  type ExitScanResult,
  type GateScanRequest,
  type GateList,
  type GateListQuery,
  type GateToday,
  type GateTodayQuery,
  type ParkingSession,
} from "@chlat/contracts";
import type { Request } from "express";

import { ACTOR_HEADER, type ActorContext } from "../../common/auth/actor.js";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import { requireActor } from "../members/members.controller.js";
import { GateService } from "./gate.service.js";

/** A request after `JwtAuthGuard` has attached the actor. */
type AuthedRequest = Request & { [ACTOR_HEADER]?: ActorContext };

/**
 * The gate (ADR-014 §3–§5), under `/api/v1/gate`.
 *
 * | Route | Permission (at `siteId`) | Contract | Day |
 * |---|---|---|---|
 * | `POST /gate/entry/scan` | `site.sessions.create` | `scanEntryRoute` | 10 (SmartPass), 11 (guest) |
 * | `POST /gate/entry/guest/{sessionId}/confirm` | `site.sessions.create` | `confirmGuestEntryRoute` | 11 |
 * | `POST /gate/exit/scan` | `site.ticket.verify` | `scanExitRoute` | 12 |
 * | `POST /gate/exit/{sessionId}/approve` | `site.exit.complete` | `approveExitRoute` | 12 |
 * | `GET /gate/today?siteId=` | `site.sessions.read` | `gateTodayRoute` | 16 |
 * | `GET /gate/list?siteId=&view=` | `site.sessions.read` | `gateListRoute` | 19 |
 *
 * `SiteScopeGuard` checks the guard is assigned to the site before a handler
 * runs: from `siteId` in the body (the scans), in the query (today), or from
 * the session named by `:sessionId` (the confirmation, the exit approval).
 */
@Controller("gate")
export class GateController {
  constructor(private readonly gate: GateService) {}

  @Post("entry/scan")
  @RequirePermissions("site.sessions.create")
  @HttpCode(HttpStatus.OK)
  scanEntry(
    @Body(new ZodValidationPipe(GateScanRequestSchema)) body: GateScanRequest,
    @Req() req: AuthedRequest,
  ): Promise<EntryScanResult> {
    return this.gate.scanEntry(requireActor(req), body);
  }

  /** `plateMatches: true` is required: the guard confirms they compared it. */
  @Post("entry/guest/:sessionId/confirm")
  @RequirePermissions("site.sessions.create")
  @HttpCode(HttpStatus.OK)
  confirmGuestEntry(
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Body(new ZodValidationPipe(ConfirmGuestEntryRequestSchema)) _body: ConfirmGuestEntryRequest,
    @Req() req: AuthedRequest,
  ): Promise<ParkingSession> {
    return this.gate.confirmGuestEntry(requireActor(req), sessionId);
  }

  @Post("exit/scan")
  @RequirePermissions("site.ticket.verify")
  @HttpCode(HttpStatus.OK)
  scanExit(
    @Req() req: AuthedRequest,
    @Body(new ZodValidationPipe(GateScanRequestSchema)) body: GateScanRequest,
  ): Promise<ExitScanResult> {
    return this.gate.scanExit(requireActor(req), body);
  }

  @Post("exit/:sessionId/approve")
  @RequirePermissions("site.exit.complete")
  @HttpCode(HttpStatus.OK)
  approveExit(
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Body(new ZodValidationPipe(ApproveExitRequestSchema)) body: ApproveExitRequest,
    @Req() req: AuthedRequest,
  ): Promise<ParkingSession> {
    return this.gate.approveExit(requireActor(req), sessionId, body);
  }

  /** The guard dashboard's numbers for one site. */
  @Get("list")
  @RequirePermissions("site.sessions.read")
  list(@Query(new ZodValidationPipe(GateListQuerySchema)) query: GateListQuery): Promise<GateList> {
    return this.gate.list(query.siteId, query.view);
  }

  @Get("today")
  @RequirePermissions("site.sessions.read")
  today(
    @Query(new ZodValidationPipe(GateTodayQuerySchema)) query: GateTodayQuery,
  ): Promise<GateToday> {
    return this.gate.today(query.siteId);
  }
}
