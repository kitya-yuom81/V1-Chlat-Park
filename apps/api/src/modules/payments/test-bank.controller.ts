import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
} from "@nestjs/common";
import {
  TestBankConfirmRequestSchema,
  type PaymentStatusResponse,
  type TestBankConfirmRequest,
} from "@chlat/contracts";
import type { Request, Response } from "express";

import { Public } from "../../common/decorators/public.decorator.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import {
  enforcePublicRateLimit,
  PublicRateLimiter,
} from "../../common/rate-limit/public-rate-limiter.js";
import { PaymentsService } from "./payments.service.js";

/**
 * The test bank's callback (ADR-014 §5), under `/api/v1/payments/test-bank`.
 *
 * | Route | Who | Contract |
 * |---|---|---|
 * | `POST /payments/test-bank/{paymentId}/confirm` | anyone, development only | `confirmTestBankPaymentRoute` |
 *
 * It plays the bank: `PAID` settles the payment, `FAILED` fails it. It
 * answers only while `PAYMENT_PROVIDER` is `test-bank` and never in
 * production. The real provider's callback replaces it after the MVP.
 */
@Controller("payments/test-bank")
@Public()
export class TestBankController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly limiter: PublicRateLimiter,
  ) {}

  @Post(":paymentId/confirm")
  @HttpCode(HttpStatus.OK)
  confirm(
    @Param("paymentId", ParseUUIDPipe) paymentId: string,
    @Body(new ZodValidationPipe(TestBankConfirmRequestSchema)) body: TestBankConfirmRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PaymentStatusResponse> {
    enforcePublicRateLimit(this.limiter, "test-bank", req.ip ?? null, res);
    return this.payments.confirmTestBank(paymentId, body);
  }
}
