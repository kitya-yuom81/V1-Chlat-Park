import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res } from "@nestjs/common";
import {
  PlatePaymentLookupSchema,
  PlatePaymentStatusRequestSchema,
  type KhqrIntent,
  type PaymentStatusResponse,
  type PlateParking,
  type PlatePaymentLookup,
  type PlatePaymentStatusRequest,
} from "@chlat/contracts";
import type { Request, Response } from "express";

import { Public } from "../../common/decorators/public.decorator.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import {
  enforcePublicRateLimit,
  PublicRateLimiter,
} from "../../common/rate-limit/public-rate-limiter.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { PlateService } from "../plates/plate.service.js";
import { PaymentsService } from "./payments.service.js";

/**
 * Pay by plate: the "Pay here" poster on the wall (Day 19), under
 * `/api/v1/pay-by-plate`. Public and rate-limited.
 *
 * | Route | Bucket | Contract |
 * |---|---|---|
 * | `POST /pay-by-plate/lookup` | `plate-lookup` | `lookupPlateParkingRoute` |
 * | `POST /pay-by-plate/pay` | `plate-lookup` | `payByPlateRoute` |
 * | `POST /pay-by-plate/status` | `plate-pay` | `getPlatePaymentRoute` |
 *
 * The site and the plate find the motorcycle **parked at that site right
 * now**; anything else is the same `PARK_SESSION_NOT_FOUND`, so the answer
 * never tells whether a plate parked elsewhere or earlier. Paying only
 * settles the fee — leaving still needs the rider's QR and the guard's check —
 * so someone who types another person's plate can only pay for them.
 */
@Controller("pay-by-plate")
@Public()
export class PlatePaymentsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plates: PlateService,
    private readonly payments: PaymentsService,
    private readonly limiter: PublicRateLimiter,
  ) {}

  @Post("lookup")
  @HttpCode(HttpStatus.OK)
  async lookup(
    @Body(new ZodValidationPipe(PlatePaymentLookupSchema)) body: PlatePaymentLookup,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PlateParking> {
    enforcePublicRateLimit(this.limiter, "plate-lookup", req.ip ?? null, res);
    const parked = await this.parked(body);
    const [quote, settled] = await Promise.all([
      this.payments.quote(parked.id),
      this.prisma.payment.count({
        where: { sessionId: parked.id, status: { in: ["PAID", "EXEMPT"] } },
      }),
    ]);
    return {
      siteName: parked.site.name,
      plateIdOriginal: parked.plateIdOriginal,
      plateProvince: parked.plateProvince,
      entryAt: parked.entryAt,
      durationMinutes: quote.durationMinutes,
      fee: { amountMinor: quote.amountMinor, currency: quote.currency },
      paid: settled > 0,
    };
  }

  @Post("pay")
  @HttpCode(HttpStatus.CREATED)
  async pay(
    @Body(new ZodValidationPipe(PlatePaymentLookupSchema)) body: PlatePaymentLookup,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<KhqrIntent> {
    enforcePublicRateLimit(this.limiter, "plate-lookup", req.ip ?? null, res);
    const parked = await this.parked(body);
    return this.payments.pay(parked.id, null);
  }

  @Post("status")
  @HttpCode(HttpStatus.OK)
  async status(
    @Body(new ZodValidationPipe(PlatePaymentStatusRequestSchema)) body: PlatePaymentStatusRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PaymentStatusResponse> {
    enforcePublicRateLimit(this.limiter, "plate-pay", req.ip ?? null, res);
    const parked = await this.parked(body);
    return this.payments.status(parked.id, body.paymentId);
  }

  /** The motorcycle with this plate parked at this site right now. */
  private async parked(input: PlatePaymentLookup) {
    const plate = this.plates.identify(input.plateId, input.plateProvince);
    const session = await this.prisma.parkingSession.findFirst({
      where: {
        site: { code: input.siteCode, status: "active" },
        plateProvince: plate.province,
        plateIdNormalized: plate.normalized,
        status: { in: ["ACTIVE", "EXIT_PENDING"] },
      },
      select: {
        id: true,
        plateIdOriginal: true,
        plateProvince: true,
        entryAt: true,
        site: { select: { name: true } },
      },
    });
    if (!session) {
      throw new ApiException(
        "PARK_SESSION_NOT_FOUND",
        "No motorcycle with this plate is parked here.",
      );
    }
    return session;
  }
}
