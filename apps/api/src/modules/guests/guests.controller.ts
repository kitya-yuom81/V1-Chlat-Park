import { Body, Controller, HttpCode, HttpStatus, Post, Req, Res } from "@nestjs/common";
import {
  CreateGuestEntryRequestSchema,
  GuestCredentialRequestSchema,
  RecoverGuestRequestSchema,
  type CreateGuestEntryRequest,
  type CreateGuestEntryResponse,
  type GuestCredentialRequest,
  type GuestSession,
  type IssuedQr,
  type RecoverGuestRequest,
  type RecoverGuestResponse,
} from "@chlat/contracts";
import type { Request, Response } from "express";

import { Public } from "../../common/decorators/public.decorator.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import {
  enforcePublicRateLimit,
  PublicRateLimiter,
} from "../../common/rate-limit/public-rate-limiter.js";
import { GuestsService } from "./guests.service.js";

/**
 * Guest routes (ADR-014 §4), under `/api/v1/guest`. All public and
 * rate-limited; the credential travels in the body, never in a URL.
 *
 * | Route | Bucket | Contract |
 * |---|---|---|
 * | `POST /guest/entries` | `guest-entry` | `createGuestEntryRoute` |
 * | `POST /guest/session` | `guest` | `getGuestSessionRoute` |
 * | `POST /guest/entries/qr` | `guest` | `renewGuestEntryQrRoute` |
 * | `POST /guest/recover` | `guest-recover` | `recoverGuestRoute` |
 *
 * The fee, payment and exit-pass routes of the same contract file arrive on
 * Day 12.
 */
@Controller("guest")
@Public()
export class GuestsController {
  constructor(
    private readonly guests: GuestsService,
    private readonly limiter: PublicRateLimiter,
  ) {}

  @Post("entries")
  @HttpCode(HttpStatus.CREATED)
  createEntry(
    @Body(new ZodValidationPipe(CreateGuestEntryRequestSchema)) body: CreateGuestEntryRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<CreateGuestEntryResponse> {
    enforcePublicRateLimit(this.limiter, "guest-entry", req.ip ?? null, res);
    return this.guests.createEntry(body);
  }

  @Post("session")
  @HttpCode(HttpStatus.OK)
  session(
    @Body(new ZodValidationPipe(GuestCredentialRequestSchema)) body: GuestCredentialRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<GuestSession> {
    enforcePublicRateLimit(this.limiter, "guest", req.ip ?? null, res);
    return this.guests.session(body.credential);
  }

  @Post("entries/qr")
  @HttpCode(HttpStatus.OK)
  renewEntryQr(
    @Body(new ZodValidationPipe(GuestCredentialRequestSchema)) body: GuestCredentialRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ entryQr: IssuedQr }> {
    enforcePublicRateLimit(this.limiter, "guest", req.ip ?? null, res);
    return this.guests.renewEntryQr(body.credential);
  }

  @Post("recover")
  @HttpCode(HttpStatus.OK)
  recover(
    @Body(new ZodValidationPipe(RecoverGuestRequestSchema)) body: RecoverGuestRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RecoverGuestResponse> {
    enforcePublicRateLimit(this.limiter, "guest-recover", req.ip ?? null, res);
    return this.guests.recover(body);
  }
}
