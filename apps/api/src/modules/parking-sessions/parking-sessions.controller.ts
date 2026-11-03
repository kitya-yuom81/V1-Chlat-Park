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
  ActivateSessionRequestSchema,
  CancelSessionRequestSchema,
  CreateSessionRequestSchema,
  ListSessionsQuerySchema,
  type ActivateSessionRequest,
  type CancelSessionRequest,
  type CreateSessionRequest,
  type ListSessionsQuery,
  type PaginatedResponse,
  type ParkingSession,
} from "@chlat/contracts";
import type { Request } from "express";

import { ACTOR_HEADER, type ActorContext } from "../../common/auth/actor.js";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import { type CreatedSession, ParkingSessionsService } from "./parking-sessions.service.js";

/** A request after `JwtAuthGuard` has attached the actor. */
type AuthedRequest = Request & { [ACTOR_HEADER]?: ActorContext };

/**
 * Parking-session routes.
 *
 * | Route | Permission (at the session's site) | Contract |
 * |---|---|---|
 * | `GET /parking-sessions?siteId=…` | `site.sessions.read` | `listSessionsRoute` |
 * | `POST /parking-sessions` | `site.sessions.create` | `createSessionRoute` |
 * | `GET /parking-sessions/{sessionId}` | `site.sessions.read` | `getSessionRoute` |
 * | `POST /parking-sessions/{sessionId}/activate` | `site.sessions.activate` | `activateSessionRoute` |
 * | `POST /parking-sessions/{sessionId}/cancel` | `site.sessions.cancel` | `cancelSessionRoute` |
 *
 * Every permission here is site-scoped, so `SiteScopeGuard` checks the site
 * before a handler runs: from `siteId` in the query (list) or the body
 * (create), or from the session named by `:sessionId` (the others).
 */
@Controller("parking-sessions")
export class ParkingSessionsController {
  constructor(private readonly sessions: ParkingSessionsService) {}

  @Get()
  @RequirePermissions("site.sessions.read")
  list(
    @Query(new ZodValidationPipe(ListSessionsQuerySchema)) query: ListSessionsQuery,
  ): Promise<PaginatedResponse<ParkingSession>> {
    return this.sessions.list(query);
  }

  /**
   * The entry. The body is `{ siteId, plateId, note? }` and nothing else: a
   * client that sends `status`, `entryAt` or a fee gets a 400 (SESSION-003).
   */
  @Post()
  @RequirePermissions("site.sessions.create")
  @HttpCode(HttpStatus.CREATED)
  create(
    @Body(new ZodValidationPipe(CreateSessionRequestSchema)) body: CreateSessionRequest,
    @Req() req: AuthedRequest,
  ): Promise<CreatedSession> {
    return this.sessions.create(requireActor(req), body);
  }

  @Get(":sessionId")
  @RequirePermissions("site.sessions.read")
  get(@Param("sessionId", ParseUUIDPipe) sessionId: string): Promise<ParkingSession> {
    return this.sessions.get(sessionId);
  }

  @Post(":sessionId/activate")
  @RequirePermissions("site.sessions.activate")
  @HttpCode(HttpStatus.OK)
  activate(
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Body(new ZodValidationPipe(ActivateSessionRequestSchema)) body: ActivateSessionRequest,
    @Req() req: AuthedRequest,
  ): Promise<ParkingSession> {
    return this.sessions.activate(requireActor(req), sessionId, body.reason);
  }

  @Post(":sessionId/cancel")
  @RequirePermissions("site.sessions.cancel")
  @HttpCode(HttpStatus.OK)
  cancel(
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Body(new ZodValidationPipe(CancelSessionRequestSchema)) body: CancelSessionRequest,
    @Req() req: AuthedRequest,
  ): Promise<ParkingSession> {
    return this.sessions.cancel(requireActor(req), sessionId, body.reason);
  }
}

/** The actor `JwtAuthGuard` attached. Every route here requires one. */
function requireActor(req: AuthedRequest): ActorContext {
  const actor = req[ACTOR_HEADER];
  if (!actor) {
    throw new ApiException("AUTH_UNAUTHENTICATED");
  }
  return actor;
}
