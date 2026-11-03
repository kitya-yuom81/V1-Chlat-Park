import {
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
  PaginationQuerySchema,
  type ExitPass,
  type FeeQuote,
  type KhqrIntent,
  type PaginationQuery,
  type ParkingSession,
  type PaymentStatusResponse,
} from "@chlat/contracts";
import type { Request } from "express";

import { ACTOR_HEADER, type ActorContext } from "../../common/auth/actor.js";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import { requireActor } from "../members/members.controller.js";
import { MemberParkingService } from "./member-parking.service.js";
import { PaymentsService } from "./payments.service.js";

/** A request after `JwtAuthGuard` has attached the actor. */
type AuthedRequest = Request & { [ACTOR_HEADER]?: ActorContext };

/**
 * A member's parking, fee, payment and exit pass (ADR-014 §5, §8), under
 * `/api/v1/members/me`.
 *
 * | Route | Permission | Contract |
 * |---|---|---|
 * | `GET /members/me/sessions` | `account.sessions.read` | `listMemberSessionsRoute` |
 * | `GET /members/me/sessions/{id}` | `account.sessions.read` | `getMemberSessionRoute` |
 * | `GET /members/me/sessions/{id}/fee` | `account.sessions.read` | `getMemberFeeRoute` |
 * | `POST /members/me/sessions/{id}/pay` | `account.payments.create` | `payMemberSessionRoute` |
 * | `GET /members/me/payments/{id}` | `account.payments.create` | `getMemberPaymentRoute` |
 * | `POST /members/me/sessions/{id}/exit-pass` | `account.payments.create` | `issueMemberExitPassRoute` |
 *
 * The wall QR at the exit opens the payment page; a member pays from the
 * browser they are already signed in on — no separate route.
 */
@Controller("members/me")
export class MemberPaymentsController {
  constructor(
    private readonly parking: MemberParkingService,
    private readonly payments: PaymentsService,
  ) {}

  @Get("sessions")
  @RequirePermissions("account.sessions.read")
  list(
    @Query(new ZodValidationPipe(PaginationQuerySchema)) query: PaginationQuery,
    @Req() req: AuthedRequest,
  ): ReturnType<MemberParkingService["list"]> {
    return this.parking.list(requireActor(req), query);
  }

  @Get("sessions/:sessionId")
  @RequirePermissions("account.sessions.read")
  get(
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Req() req: AuthedRequest,
  ): Promise<ParkingSession> {
    return this.parking.get(requireActor(req), sessionId);
  }

  @Get("sessions/:sessionId/fee")
  @RequirePermissions("account.sessions.read")
  async fee(
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Req() req: AuthedRequest,
  ): Promise<FeeQuote> {
    return this.payments.quote(await this.parking.ownSessionId(requireActor(req), sessionId));
  }

  @Post("sessions/:sessionId/pay")
  @RequirePermissions("account.payments.create")
  @HttpCode(HttpStatus.CREATED)
  async pay(
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Req() req: AuthedRequest,
  ): Promise<KhqrIntent> {
    const actor = requireActor(req);
    return this.payments.pay(await this.parking.ownSessionId(actor, sessionId), actor.userId);
  }

  @Get("payments/:paymentId")
  @RequirePermissions("account.payments.create")
  async payment(
    @Param("paymentId", ParseUUIDPipe) paymentId: string,
    @Req() req: AuthedRequest,
  ): Promise<PaymentStatusResponse> {
    const sessionId = await this.parking.sessionIdOfOwnPayment(requireActor(req), paymentId);
    return this.payments.status(sessionId, paymentId);
  }

  @Post("sessions/:sessionId/exit-pass")
  @RequirePermissions("account.payments.create")
  @HttpCode(HttpStatus.CREATED)
  async exitPass(
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
    @Req() req: AuthedRequest,
  ): Promise<ExitPass> {
    const actor = requireActor(req);
    return this.payments.issueExitPass(
      await this.parking.ownSessionId(actor, sessionId),
      actor.userId,
    );
  }
}
