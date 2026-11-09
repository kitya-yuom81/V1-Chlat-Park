import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import {
  AddMotorcycleRequestSchema,
  PollDeviceLinkRequestSchema,
  RegisterMemberRequestSchema,
  StartDeviceLinkRequestSchema,
  UpdateMemberRequestSchema,
  type AddMotorcycleRequest,
  type MemberDashboard,
  type MemberProfile,
  type MemberRegistration,
  type PollDeviceLinkRequest,
  type PollDeviceLinkResponse,
  type RegisterMemberRequest,
  type RegisterMemberResponse,
  type RegistrationWithQr,
  type SmartPass,
  type StartDeviceLinkRequest,
  type StartDeviceLinkResponse,
  type UpdateMemberRequest,
} from "@chlat/contracts";
import type { Request, Response } from "express";

import { ACTOR_HEADER, type ActorContext } from "../../common/auth/actor.js";
import { setSessionCookies } from "../../common/auth/cookies.js";
import { Public } from "../../common/decorators/public.decorator.js";
import { RequirePermissions } from "../../common/decorators/require-permissions.decorator.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { ZodValidationPipe } from "../../common/pipes/zod-validation.pipe.js";
import {
  type PublicRateLimitBucket,
  PublicRateLimiter,
} from "../../common/rate-limit/public-rate-limiter.js";
import type { ClientInfo } from "../auth/token.service.js";
import { DeviceLinksService } from "./device-links.service.js";
import { MembersService } from "./members.service.js";
import { MAX_PHOTO_BYTES, type UploadedPhoto } from "./photo-storage.service.js";
import { SmartPassService } from "./smartpass.service.js";

/** A request after `JwtAuthGuard` has attached the actor. */
type AuthedRequest = Request & { [ACTOR_HEADER]?: ActorContext };

/**
 * One photo in the `photo` field, kept in memory, at most 5 MB. A bigger
 * file is cut off by multer and answered 413 before it is all read.
 */
const photoUpload = FileInterceptor("photo", {
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 0, parts: 1 },
});

/**
 * Member routes (ADR-014 §8), under `/api/v1/members`.
 *
 * | Route | Who | Contract |
 * |---|---|---|
 * | `POST /members/register` | anyone (public, rate-limited) | `registerMemberRoute` |
 * | `POST /members/device-link` | anyone (public, rate-limited) | `startDeviceLinkRoute` |
 * | `POST /members/device-link/poll` | the new phone (public, rate-limited) | `pollDeviceLinkRoute` |
 * | `GET /members/me` | the member | `getMemberDashboardRoute` |
 * | `PATCH /members/me` | the member | `updateMemberRoute` |
 * | `PUT /members/me/photo` | the member | `uploadMemberPhotoRoute` |
 * | `POST /members/me/motorcycles` | the member | `addMotorcycleRoute` |
 * | `PUT /members/me/registrations/{id}/photo` | the member | `uploadMotorcyclePhotoRoute` |
 * | `POST /members/me/registrations/{id}/qr` | the member | `renewRegistrationQrRoute` |
 * | `GET /members/me/smartpass` | the member | `listSmartPassesRoute` |
 * | `POST /members/me/smartpass/{id}/change` | the member | `changeSmartPassRoute` |
 *
 * Everything under `/members/me` acts on the caller's own account: the id
 * always comes from the token, never from the request.
 *
 * The history, fee and payment routes of the same contract file arrive on
 * Days 11–12.
 */
@Controller("members")
export class MembersController {
  constructor(
    private readonly members: MembersService,
    private readonly deviceLinks: DeviceLinksService,
    private readonly smartPasses: SmartPassService,
    private readonly limiter: PublicRateLimiter,
  ) {}

  @Post("register")
  @Public()
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body(new ZodValidationPipe(RegisterMemberRequestSchema)) body: RegisterMemberRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<RegisterMemberResponse> {
    const client = clientInfo(req);
    this.rateLimit("member-register", client, res);

    const session = await this.members.register(body, client);
    setSessionCookies(res, session.cookies);
    return session.body;
  }

  @Post("device-link")
  @Public()
  @HttpCode(HttpStatus.CREATED)
  startDeviceLink(
    @Body(new ZodValidationPipe(StartDeviceLinkRequestSchema)) body: StartDeviceLinkRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StartDeviceLinkResponse> {
    this.rateLimit("device-link-start", clientInfo(req), res);
    return this.deviceLinks.start(body.phone);
  }

  @Post("device-link/poll")
  @Public()
  @HttpCode(HttpStatus.OK)
  async pollDeviceLink(
    @Body(new ZodValidationPipe(PollDeviceLinkRequestSchema)) body: PollDeviceLinkRequest,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<PollDeviceLinkResponse> {
    const client = clientInfo(req);
    this.rateLimit("device-link-poll", client, res);

    const result = await this.deviceLinks.poll(body.pollToken, client);
    if (result.cookies) {
      setSessionCookies(res, result.cookies);
    }
    return result.body;
  }

  @Get("me")
  @RequirePermissions("account.profile.manage")
  dashboard(@Req() req: AuthedRequest): Promise<MemberDashboard> {
    return this.members.dashboard(requireActor(req));
  }

  @Patch("me")
  @RequirePermissions("account.profile.manage")
  update(
    @Body(new ZodValidationPipe(UpdateMemberRequestSchema)) body: UpdateMemberRequest,
    @Req() req: AuthedRequest,
  ): Promise<MemberProfile> {
    return this.members.update(requireActor(req), body);
  }

  @Put("me/photo")
  @RequirePermissions("account.profile.manage")
  @UseInterceptors(photoUpload)
  setPhoto(
    @UploadedFile() file: UploadedPhoto | undefined,
    @Req() req: AuthedRequest,
  ): Promise<MemberProfile> {
    return this.members.setMemberPhoto(requireActor(req), file);
  }

  /** The member's own photo. `private, no-store`, like every rider photo. */
  @Get("me/photo")
  @RequirePermissions("account.profile.manage")
  async photo(@Req() req: AuthedRequest, @Res() res: Response): Promise<void> {
    sendPhoto(res, await this.members.ownPhoto(requireActor(req), null));
  }

  /** The photo of a motorcycle this member rides. */
  @Get("me/registrations/:registrationId/photo")
  @RequirePermissions("account.motorcycles.manage")
  async motorcyclePhoto(
    @Param("registrationId", ParseUUIDPipe) registrationId: string,
    @Req() req: AuthedRequest,
    @Res() res: Response,
  ): Promise<void> {
    sendPhoto(res, await this.members.ownPhoto(requireActor(req), registrationId));
  }

  @Post("me/motorcycles")
  @RequirePermissions("account.motorcycles.manage")
  @HttpCode(HttpStatus.CREATED)
  addMotorcycle(
    @Body(new ZodValidationPipe(AddMotorcycleRequestSchema)) body: AddMotorcycleRequest,
    @Req() req: AuthedRequest,
  ): Promise<RegistrationWithQr> {
    return this.members.addMotorcycle(requireActor(req), body);
  }

  @Put("me/registrations/:registrationId/photo")
  @RequirePermissions("account.motorcycles.manage")
  @UseInterceptors(photoUpload)
  setMotorcyclePhoto(
    @Param("registrationId", ParseUUIDPipe) registrationId: string,
    @UploadedFile() file: UploadedPhoto | undefined,
    @Req() req: AuthedRequest,
  ): Promise<MemberRegistration> {
    return this.members.setMotorcyclePhoto(requireActor(req), registrationId, file);
  }

  @Post("me/registrations/:registrationId/qr")
  @RequirePermissions("account.motorcycles.manage")
  @HttpCode(HttpStatus.OK)
  renewRegistrationQr(
    @Param("registrationId", ParseUUIDPipe) registrationId: string,
    @Req() req: AuthedRequest,
  ): Promise<RegistrationWithQr> {
    return this.members.renewRegistrationQr(requireActor(req), registrationId);
  }

  @Get("me/smartpass")
  @RequirePermissions("account.motorcycles.manage")
  listSmartPasses(@Req() req: AuthedRequest): Promise<{ data: SmartPass[] }> {
    return this.smartPasses.list(requireActor(req));
  }

  /** "Change QR": the old SmartPass stops working at once. */
  @Post("me/smartpass/:registrationId/change")
  @RequirePermissions("account.motorcycles.manage")
  @HttpCode(HttpStatus.OK)
  changeSmartPass(
    @Param("registrationId", ParseUUIDPipe) registrationId: string,
    @Req() req: AuthedRequest,
  ): Promise<SmartPass> {
    return this.smartPasses.change(requireActor(req), registrationId);
  }

  /** Count the request against its public bucket, or answer 429. */
  private rateLimit(bucket: PublicRateLimitBucket, client: ClientInfo, res: Response): void {
    const wait = this.limiter.hit(bucket, client.ip ?? "unknown");
    if (wait > 0) {
      res.setHeader("Retry-After", String(wait));
      throw new ApiException("RATE_LIMITED", "Too many requests. Try again later.", {
        retryAfterSeconds: wait,
      });
    }
  }
}

/** The caller's IP and user agent, for the audit trail. */
export function clientInfo(req: Request): ClientInfo {
  const userAgent = req.headers["user-agent"];
  return {
    ip: req.ip ?? null,
    userAgent: typeof userAgent === "string" ? userAgent : null,
  };
}

/** The actor `JwtAuthGuard` attached. Every non-public route here has one. */
export function requireActor(req: AuthedRequest): ActorContext {
  const actor = req[ACTOR_HEADER];
  if (!actor) {
    throw new ApiException("AUTH_UNAUTHENTICATED");
  }
  return actor;
}

/** An image answer that no shared cache may keep (someone's face, a plate). */
function sendPhoto(res: Response, photo: { bytes: Buffer; contentType: string }): void {
  res.setHeader("Content-Type", photo.contentType);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.status(200).send(photo.bytes);
}
