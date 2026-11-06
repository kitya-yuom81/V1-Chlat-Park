import { Injectable } from "@nestjs/common";
import type {
  ApproveDeviceLinkRequest,
  DeviceLinkPreview,
  PollDeviceLinkResponse,
  StartDeviceLinkResponse,
} from "@chlat/contracts";

import type { ActorContext } from "../../common/auth/actor.js";
import { hashOpaqueToken, newOpaqueToken } from "../../common/crypto/opaque-token.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { AuditService } from "../audit/audit.service.js";
import { AuthService, type IssuedSession } from "../auth/auth.service.js";
import { type ClientInfo, TokenService } from "../auth/token.service.js";
import {
  MEMBER_SELECT,
  MOTORCYCLE_SELECT,
  toMemberProfile,
  toMotorcycle,
} from "./member.mapper.js";

/** How long a device QR works: 10 minutes. */
export const DEVICE_LINK_TTL_MS = 10 * 60 * 1000;

/** After a guard approves, how long the new phone has to collect its session. */
export const DEVICE_LINK_COLLECT_MS = 2 * 60 * 1000;

/**
 * "Sign in on this phone" — a member's new phone, approved by a guard
 * (ADR-014 §1).
 *
 * A member has no password. When they get a new phone or clear their
 * browser:
 *
 * 1. The new phone sends the phone number (`start`) and shows the device QR
 *    it gets back. It keeps the poll token to itself.
 * 2. A guard scans the QR (`scan`), sees the member's photo and motorcycles,
 *    checks the person in front of them, and approves (`approve`).
 * 3. The new phone's next poll (`poll`) receives a new session — once.
 *
 * **No phone enumeration.** `start` answers the same way for any phone
 * number: a link is always created. For a number that is not a member the
 * link has no user, and it can never be approved.
 *
 * **Two secrets, two holders.** The device QR is shown on the screen, so a
 * bystander may see it; it is only good for a guard's scan. The poll token
 * never leaves the new phone, and it is the only thing that collects the
 * session. Both are stored as SHA-256.
 */
@Injectable()
export class DeviceLinksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
  ) {}

  /** `POST /members/device-link`. */
  async start(phone: string): Promise<StartDeviceLinkResponse> {
    const member = await this.prisma.user.findFirst({
      where: { phone, role: "user", status: "active", riderProfile: { isNot: null } },
      select: { id: true },
    });

    const deviceToken = newOpaqueToken();
    const pollToken = newOpaqueToken();
    const expiresAt = new Date(Date.now() + DEVICE_LINK_TTL_MS);

    await this.prisma.deviceLink.create({
      data: {
        userId: member?.id ?? null,
        deviceTokenHash: hashOpaqueToken(deviceToken),
        pollTokenHash: hashOpaqueToken(pollToken),
        expiresAt,
      },
    });

    return { deviceQr: { token: deviceToken, expiresAt }, pollToken };
  }

  /**
   * `POST /members/device-link/poll`.
   *
   * An unknown or already-collected poll token answers `EXPIRED`, like a
   * link that ran out: the caller learns nothing more.
   */
  async poll(
    pollToken: string,
    client: ClientInfo,
  ): Promise<
    IssuedSession<PollDeviceLinkResponse> | { body: PollDeviceLinkResponse; cookies: null }
  > {
    const link = await this.prisma.deviceLink.findUnique({
      where: { pollTokenHash: hashOpaqueToken(pollToken) },
      select: { id: true, userId: true, expiresAt: true, approvedAt: true, consumedAt: true },
    });

    const now = new Date();
    if (!link || link.consumedAt || link.expiresAt <= now) {
      return { body: { status: "EXPIRED", auth: null }, cookies: null };
    }
    if (!link.approvedAt || !link.userId) {
      return { body: { status: "PENDING", auth: null }, cookies: null };
    }

    // Collect exactly once, even if two polls arrive together.
    const claimed = await this.prisma.deviceLink.updateMany({
      where: { id: link.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (claimed.count !== 1) {
      return { body: { status: "EXPIRED", auth: null }, cookies: null };
    }

    const session = await this.auth.startSession(link.userId, client, {
      action: "auth.login",
      via: "device_link",
    });
    return { body: { status: "APPROVED", auth: session.body }, cookies: session.cookies };
  }

  /**
   * `POST /guard/device-links/scan` — what the guard checks.
   *
   * @throws {ApiException} `SCAN_QR_INVALID` for a QR that is not a live
   *         device QR of a member; `SCAN_QR_EXPIRED` when it ran out.
   */
  async scan(qrToken: string): Promise<DeviceLinkPreview> {
    const link = await this.prisma.deviceLink.findUnique({
      where: { deviceTokenHash: hashOpaqueToken(qrToken) },
      select: { id: true, userId: true, expiresAt: true, approvedAt: true },
    });

    if (!link || !link.userId || link.approvedAt) {
      throw new ApiException("SCAN_QR_INVALID");
    }
    if (link.expiresAt <= new Date()) {
      throw new ApiException("SCAN_QR_EXPIRED");
    }

    const [member, rides] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: link.userId }, select: MEMBER_SELECT }),
      this.prisma.motorcycleRider.findMany({
        where: { riderUserId: link.userId, status: { in: ["PENDING", "APPROVED"] } },
        orderBy: { createdAt: "asc" },
        select: { id: true, motorcycle: { select: MOTORCYCLE_SELECT } },
      }),
    ]);
    if (!member?.phone || !member.riderProfile) {
      throw new ApiException("SCAN_QR_INVALID");
    }

    return {
      deviceLinkId: link.id,
      member: toMemberProfile(member),
      // The rider photo belongs to the member; any of their registrations serves it.
      photoRegistrationId: member.riderProfile.photoKey ? (rides[0]?.id ?? null) : null,
      motorcycles: rides.map((ride) => toMotorcycle(ride.motorcycle)),
      expiresAt: link.expiresAt,
    };
  }

  /**
   * `POST /guard/device-links/{id}/approve`.
   *
   * The guard has checked the person. The new phone may now collect its
   * session, within `DEVICE_LINK_COLLECT_MS`. With `revokeOtherSessions`
   * (a lost or stolen phone), every other browser of the member is signed
   * out at once.
   */
  async approve(actor: ActorContext, deviceLinkId: string, input: ApproveDeviceLinkRequest) {
    if (!actor.guardProfileId) {
      throw new ApiException("AUTHZ_PERMISSION_DENIED", "Only a guard can approve a new phone.");
    }

    const now = new Date();
    const approved = await this.prisma.deviceLink.updateMany({
      where: { id: deviceLinkId, userId: { not: null }, approvedAt: null, expiresAt: { gt: now } },
      data: {
        approvedByGuardId: actor.guardProfileId,
        approvedAtSiteId: input.siteId,
        approvedAt: now,
        expiresAt: new Date(now.getTime() + DEVICE_LINK_COLLECT_MS),
      },
    });

    const link = await this.prisma.deviceLink.findUnique({
      where: { id: deviceLinkId },
      select: { userId: true, expiresAt: true, approvedAt: true },
    });

    if (approved.count !== 1) {
      if (!link || !link.userId) throw new ApiException("NOT_FOUND");
      if (link.approvedAt) throw new ApiException("SCAN_QR_INVALID");
      throw new ApiException("SCAN_QR_EXPIRED");
    }

    const memberId = link?.userId ?? null;
    let revokedSessions = 0;
    if (memberId && input.revokeOtherSessions) {
      revokedSessions = await this.tokens.revokeAllForUser(memberId, "device_replaced");
    }

    await this.audit.write({
      action: "member.device_link_approved",
      entityType: "user",
      entityId: memberId,
      actorUserId: actor.userId,
      siteId: input.siteId,
      metadata: { deviceLinkId, revokeOtherSessions: input.revokeOtherSessions, revokedSessions },
    });
  }
}
