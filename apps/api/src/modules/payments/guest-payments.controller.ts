import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res } from "@nestjs/common";
import {
  GuestCredentialRequestSchema,
  GuestPaymentStatusRequestSchema,
  type ExitPass,
  type FeeQuote,
  type GuestCredentialRequest,
  type GuestPaymentStatusRequest,
  type KhqrIntent,
  type PaymentStatusResponse,
} from "@chlat/contracts";
import type { Request, Response } from "express";

import { Public } from "../../common/decorators/public.decorator.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import {
  enforcePublicRateLimit,
  PublicRateLimiter,
} from "../../common/rate-limit/public-rate-limiter.js";
import { GuestsService } from "../guests/guests.service.js";
import { PaymentsService } from "./payments.service.js";

/**
 * A guest's fee, payment and exit pass (ADR-014 §4–§5), under
 * `/api/v1/guest`. Public and rate-limited (`guest` bucket); the credential
 * travels in the body. A guest who lost it recovers first (`/guest/recover`).
 *
 * | Route | Contract |
 * |---|---|
 * | `POST /guest/fee` | `getGuestFeeRoute` |
 * | `POST /guest/pay` | `payGuestSessionRoute` |
 * | `POST /guest/payment-status` | `getGuestPaymentRoute` |
 * | `POST /guest/exit-pass` | `issueGuestExitPassRoute` |
 */
@Controller("guest")
@Public()
export class GuestPaymentsController {
  constructor(
    private readonly guests: GuestsService,
    private readonly payments: PaymentsService,
    private readonly limiter: PublicRateLimiter,
  ) {}

  @Post("fee")
  @HttpCode(HttpStatus.OK)
  async fee(
    @Body(new ZodValidationPipe(GuestCredentialRequestSchema)) body: GuestCredentialRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<FeeQuote> {
    enforcePublicRateLimit(this.limiter, "guest", req.ip ?? null, res);
    return this.payments.quote(await this.guests.sessionIdFor(body.credential));
  }

  @Post("pay")
  @HttpCode(HttpStatus.CREATED)
  async pay(
    @Body(new ZodValidationPipe(GuestCredentialRequestSchema)) body: GuestCredentialRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<KhqrIntent> {
    enforcePublicRateLimit(this.limiter, "guest", req.ip ?? null, res);
    return this.payments.pay(await this.guests.sessionIdFor(body.credential), null);
  }

  @Post("payment-status")
  @HttpCode(HttpStatus.OK)
  async paymentStatus(
    @Body(new ZodValidationPipe(GuestPaymentStatusRequestSchema)) body: GuestPaymentStatusRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PaymentStatusResponse> {
    enforcePublicRateLimit(this.limiter, "guest", req.ip ?? null, res);
    const sessionId = await this.guests.sessionIdFor(body.credential);
    return this.payments.status(sessionId, body.paymentId);
  }

  @Post("exit-pass")
  @HttpCode(HttpStatus.CREATED)
  async exitPass(
    @Body(new ZodValidationPipe(GuestCredentialRequestSchema)) body: GuestCredentialRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ExitPass> {
    enforcePublicRateLimit(this.limiter, "guest", req.ip ?? null, res);
    return this.payments.issueExitPass(await this.guests.sessionIdFor(body.credential), null);
  }
}
