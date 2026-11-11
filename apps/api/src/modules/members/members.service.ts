import { readFile } from "node:fs/promises";

import { Injectable } from "@nestjs/common";
import type {
  AddMotorcycleRequest,
  IssuedQr,
  LoginResponse,
  MemberDashboard,
  MemberProfile,
  MemberRegistration,
  MotorcycleInput,
  RegisterMemberRequest,
  RegisterMemberResponse,
  RegistrationWithQr,
  UpdateMemberRequest,
} from "@chlat/contracts";

import type { ActorContext } from "../../common/auth/actor.js";
import { hashOpaqueToken, newOpaqueToken } from "../../common/crypto/opaque-token.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { Prisma } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { AuditService } from "../audit/audit.service.js";
import { AuthService, type IssuedSession } from "../auth/auth.service.js";
import type { ClientInfo } from "../auth/token.service.js";
import { OPEN_SESSION_STATUSES } from "../parking-sessions/session-state-machine.js";
import { SESSION_SELECT, toParkingSession } from "../parking-sessions/session.mapper.js";
import { PlateService } from "../plates/plate.service.js";
import {
  MEMBER_SELECT,
  REGISTRATION_SELECT,
  toMemberProfile,
  toMemberRegistration,
} from "./member.mapper.js";
import { PhotoStorageService, type UploadedPhoto } from "./photo-storage.service.js";

/** How long a registration QR works: 24 hours (ADR-014 §2). */
export const REGISTRATION_QR_TTL_MS = 24 * 60 * 60 * 1000;

type Tx = Prisma.TransactionClient;

/** A registration that starts over: the previous review is wiped. */
const CLEARED_REVIEW = {
  reviewedByGuardId: null,
  reviewedAtSiteId: null,
  reviewedAt: null,
  rejectionReason: null,
  revokedAt: null,
  revokedReason: null,
} as const;

/**
 * Members: registration and the member's own account (ADR-014 §1–§2).
 *
 * A member types their phone number **once**, when they register. The
 * registration response signs the browser in, and the browser stays signed
 * in (a member's session slides: 30 days from the last use). There is no
 * password and no PIN. A new phone signs in through a guard
 * (`DeviceLinksService`).
 *
 * Every motorcycle starts `PENDING`. The member shows the one-time
 * registration QR to a guard, who checks the rider and the motorcycle and
 * approves it (Day 10). Only then does the member get a SmartPass.
 */
@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly plates: PlateService,
    private readonly photos: PhotoStorageService,
    private readonly auth: AuthService,
  ) {}

  /**
   * `POST /members/register`.
   *
   * Creates the member, their profile, the motorcycle (or the link to the
   * motorcycle they share) and a `PENDING` registration with its QR — all in
   * one transaction — then signs the browser in.
   *
   * @throws {ApiException} `MEMBER_PHONE_TAKEN`, `MOTORCYCLE_ALREADY_REGISTERED`,
   *         `MOTORCYCLE_NOT_FOUND`, `PARK_PLATE_INVALID`.
   */
  async register(
    input: RegisterMemberRequest,
    client: ClientInfo,
  ): Promise<IssuedSession<RegisterMemberResponse>> {
    const qr = newRegistrationQr();

    const { userId, registrationId } = await this.withUniqueErrors(() =>
      this.prisma.$transaction(async (tx) => {
        const taken = await tx.user.findUnique({
          where: { phone: input.phone },
          select: { id: true },
        });
        if (taken) {
          throw new ApiException("MEMBER_PHONE_TAKEN");
        }

        const user = await tx.user.create({
          data: {
            phone: input.phone,
            displayName: input.fullName,
            role: "user",
            scopeKind: "self",
            status: "active",
            passwordHash: null,
            riderProfile: {
              create: {
                fullName: input.fullName,
                institution: input.institution,
                studentId: input.studentId ?? null,
              },
            },
          },
          select: { id: true },
        });

        const registration = await this.createRegistration(tx, user.id, input, qr);
        return { userId: user.id, registrationId: registration.id };
      }),
    );

    await this.audit.write({
      action: "member.registered",
      entityType: "motorcycle_rider",
      entityId: registrationId,
      actorUserId: userId,
      metadata: { ip: client.ip, userAgent: client.userAgent },
    });

    const session = await this.auth.startSession(userId, client, {
      action: "auth.login",
      via: "registration",
    });

    const [member, registration] = await Promise.all([
      this.loadMember(userId),
      this.loadRegistration(userId, registrationId),
    ]);

    return {
      body: {
        auth: session.body satisfies LoginResponse,
        member,
        registration,
        registrationQr: qr.issued,
      },
      cookies: session.cookies,
    };
  }

  /** `GET /members/me` — profile, registrations, and the open session if any. */
  async dashboard(actor: ActorContext): Promise<MemberDashboard> {
    const [member, registrations, open] = await Promise.all([
      this.loadMember(actor.userId),
      this.prisma.motorcycleRider.findMany({
        where: { riderUserId: actor.userId },
        orderBy: { createdAt: "desc" },
        select: REGISTRATION_SELECT,
      }),
      this.prisma.parkingSession.findFirst({
        where: { riderUserId: actor.userId, status: { in: [...OPEN_SESSION_STATUSES] } },
        orderBy: { createdAt: "desc" },
        select: SESSION_SELECT,
      }),
    ]);

    return {
      member,
      registrations: registrations.map(toMemberRegistration),
      // An open session has not been completed, so no guard id to resolve.
      activeSession: open ? toParkingSession(open, new Map()) : null,
    };
  }

  /** `PATCH /members/me`. Only the fields sent are changed. */
  async update(actor: ActorContext, input: UpdateMemberRequest): Promise<MemberProfile> {
    await this.loadMember(actor.userId);

    await this.prisma.$transaction(async (tx) => {
      await tx.riderProfile.update({
        where: { userId: actor.userId },
        data: {
          ...(input.fullName !== undefined && { fullName: input.fullName }),
          ...(input.institution !== undefined && { institution: input.institution }),
          ...(input.studentId !== undefined && { studentId: input.studentId }),
        },
      });
      if (input.fullName !== undefined) {
        await tx.user.update({
          where: { id: actor.userId },
          data: { displayName: input.fullName },
        });
      }
      await this.audit.write(
        {
          action: "member.profile_updated",
          entityType: "user",
          entityId: actor.userId,
          actorUserId: actor.userId,
          metadata: { fields: Object.keys(input) },
        },
        tx,
      );
    });

    return this.loadMember(actor.userId);
  }

  /** `PUT /members/me/photo` — replaces the member's photo. */
  async setMemberPhoto(
    actor: ActorContext,
    file: UploadedPhoto | undefined,
  ): Promise<MemberProfile> {
    const before = await this.prisma.riderProfile.findUnique({
      where: { userId: actor.userId },
      select: { photoKey: true },
    });
    if (!before) {
      throw new ApiException("NOT_FOUND", "This account is not a member.");
    }

    const key = await this.photos.save("riders", file);
    await this.prisma.riderProfile.update({
      where: { userId: actor.userId },
      data: { photoKey: key },
    });
    await this.photos.remove(before.photoKey);

    await this.audit.write({
      action: "member.photo_updated",
      entityType: "user",
      entityId: actor.userId,
      actorUserId: actor.userId,
      metadata: {},
    });

    return this.loadMember(actor.userId);
  }

  /** `POST /members/me/motorcycles` — another motorcycle, or one to share. */
  async addMotorcycle(
    actor: ActorContext,
    input: AddMotorcycleRequest,
  ): Promise<RegistrationWithQr> {
    await this.loadMember(actor.userId);
    const qr = newRegistrationQr();

    const created = await this.withUniqueErrors(() =>
      this.prisma.$transaction((tx) => this.createRegistration(tx, actor.userId, input, qr)),
    );

    await this.audit.write({
      action: "member.motorcycle_added",
      entityType: "motorcycle_rider",
      entityId: created.id,
      actorUserId: actor.userId,
      metadata: { role: created.role },
    });

    return {
      registration: await this.loadRegistration(actor.userId, created.id),
      registrationQr: qr.issued,
    };
  }

  /**
   * `PUT /members/me/registrations/{id}/photo` — the motorcycle's photo.
   *
   * Only the member who registered the motorcycle may set it, and only while
   * the registration is `PENDING`: once a guard has checked the motorcycle
   * against its photo, the photo must not change under them.
   */
  /**
   * `GET /members/me/photo` and `GET /members/me/registrations/{id}/photo` —
   * the member's own photos, to show back to them. Only the member's own:
   * the rider photo of this account, or the motorcycle of a registration
   * this account holds (a shared rider sees the shared motorcycle's photo).
   */
  async ownPhoto(
    actor: ActorContext,
    registrationId: string | null,
  ): Promise<{ bytes: Buffer; contentType: string }> {
    let key: string | null | undefined;
    if (registrationId === null) {
      const profile = await this.prisma.riderProfile.findUnique({
        where: { userId: actor.userId },
        select: { photoKey: true },
      });
      key = profile?.photoKey;
    } else {
      const registration = await this.prisma.motorcycleRider.findFirst({
        where: { id: registrationId, riderUserId: actor.userId },
        select: { motorcycle: { select: { photoKey: true } } },
      });
      key = registration?.motorcycle.photoKey;
    }
    if (!key) {
      throw new ApiException("NOT_FOUND", "No photo was uploaded.");
    }
    try {
      const bytes = await readFile(this.photos.pathOf(key));
      return { bytes, contentType: key.endsWith(".png") ? "image/png" : "image/jpeg" };
    } catch {
      throw new ApiException("NOT_FOUND", "No photo was uploaded.");
    }
  }

  async setMotorcyclePhoto(
    actor: ActorContext,
    registrationId: string,
    file: UploadedPhoto | undefined,
  ): Promise<MemberRegistration> {
    const registration = await this.prisma.motorcycleRider.findFirst({
      where: { id: registrationId, riderUserId: actor.userId },
      select: {
        status: true,
        motorcycle: { select: { id: true, createdById: true, photoKey: true } },
      },
    });
    if (!registration || registration.motorcycle.createdById !== actor.userId) {
      throw new ApiException("REGISTRATION_NOT_FOUND");
    }
    if (registration.status !== "PENDING") {
      throw new ApiException("REGISTRATION_ALREADY_REVIEWED");
    }

    const key = await this.photos.save("motorcycles", file);
    await this.prisma.motorcycle.update({
      where: { id: registration.motorcycle.id },
      data: { photoKey: key },
    });
    await this.photos.remove(registration.motorcycle.photoKey);

    await this.audit.write({
      action: "member.motorcycle_photo_updated",
      entityType: "motorcycle",
      entityId: registration.motorcycle.id,
      actorUserId: actor.userId,
      metadata: { registrationId },
    });

    return this.loadRegistration(actor.userId, registrationId);
  }

  /**
   * `POST /members/me/registrations/{id}/qr` — a new registration QR for a
   * `PENDING` registration. The previous QR stops working at once: only one
   * hash is stored.
   */
  async renewRegistrationQr(
    actor: ActorContext,
    registrationId: string,
  ): Promise<RegistrationWithQr> {
    const qr = newRegistrationQr();

    const result = await this.prisma.motorcycleRider.updateMany({
      where: { id: registrationId, riderUserId: actor.userId, status: "PENDING" },
      data: { registrationTokenHash: qr.hash, registrationExpiresAt: qr.issued.expiresAt },
    });

    if (result.count === 0) {
      const exists = await this.prisma.motorcycleRider.findFirst({
        where: { id: registrationId, riderUserId: actor.userId },
        select: { id: true },
      });
      throw new ApiException(exists ? "REGISTRATION_ALREADY_REVIEWED" : "REGISTRATION_NOT_FOUND");
    }

    await this.audit.write({
      action: "member.registration_qr_renewed",
      entityType: "motorcycle_rider",
      entityId: registrationId,
      actorUserId: actor.userId,
      metadata: {},
    });

    return {
      registration: await this.loadRegistration(actor.userId, registrationId),
      registrationQr: qr.issued,
    };
  }

  // -------------------------------------------------------------------------

  /**
   * The motorcycle part of a registration: a new motorcycle (`PRIMARY`), or
   * a link to one that is already registered (`ADDITIONAL`, a sibling
   * sharing it).
   */
  private async createRegistration(
    tx: Tx,
    userId: string,
    choice: { motorcycle?: MotorcycleInput; sharePlateId?: string; sharePlateProvince?: string },
    qr: RegistrationQr,
  ) {
    const pending = {
      status: "PENDING" as const,
      registrationTokenHash: qr.hash,
      registrationExpiresAt: qr.issued.expiresAt,
    };

    if (choice.motorcycle) {
      const plate = this.plates.identify(
        choice.motorcycle.plateId,
        choice.motorcycle.plateProvince,
      );
      const details = {
        brand: choice.motorcycle.brand,
        model: choice.motorcycle.model,
        colour: choice.motorcycle.colour,
      };
      const existing = await tx.motorcycle.findUnique({
        where: {
          plateProvince_plateIdNormalized: {
            plateProvince: plate.province,
            plateIdNormalized: plate.normalized,
          },
        },
        select: {
          id: true,
          riders: {
            where: { role: "PRIMARY", status: { in: ["PENDING", "APPROVED"] } },
            select: { id: true },
          },
        },
      });

      if (existing && existing.riders.length > 0) {
        throw new ApiException("MOTORCYCLE_ALREADY_REGISTERED");
      }

      if (existing) {
        // The plate is known but nobody holds it any more (the registration
        // was rejected or revoked): the new registrant takes it over, with
        // the details and photo they give now.
        await tx.motorcycle.update({
          where: { id: existing.id },
          data: { ...details, photoKey: null, createdById: userId },
        });
        return tx.motorcycleRider.upsert({
          where: { motorcycleId_riderUserId: { motorcycleId: existing.id, riderUserId: userId } },
          create: { motorcycleId: existing.id, riderUserId: userId, role: "PRIMARY", ...pending },
          update: { role: "PRIMARY", ...pending, ...CLEARED_REVIEW },
          select: { id: true, role: true },
        });
      }

      const motorcycle = await tx.motorcycle.create({
        data: {
          plateIdOriginal: plate.original,
          plateProvince: plate.province,
          plateIdNormalized: plate.normalized,
          plateDigest: plate.digest,
          ...details,
          createdById: userId,
        },
        select: { id: true },
      });

      return tx.motorcycleRider.create({
        data: { motorcycleId: motorcycle.id, riderUserId: userId, role: "PRIMARY", ...pending },
        select: { id: true, role: true },
      });
    }

    const plate = this.plates.identify(choice.sharePlateId ?? "", choice.sharePlateProvince);
    const shared = await tx.motorcycle.findUnique({
      where: {
        plateProvince_plateIdNormalized: {
          plateProvince: plate.province,
          plateIdNormalized: plate.normalized,
        },
      },
      select: { id: true },
    });
    if (!shared) {
      throw new ApiException("MOTORCYCLE_NOT_FOUND");
    }

    const already = await tx.motorcycleRider.findUnique({
      where: { motorcycleId_riderUserId: { motorcycleId: shared.id, riderUserId: userId } },
      select: { id: true },
    });
    if (already) {
      throw new ApiException("MOTORCYCLE_ALREADY_REGISTERED", "You already ride this motorcycle.");
    }

    return tx.motorcycleRider.create({
      data: { motorcycleId: shared.id, riderUserId: userId, role: "ADDITIONAL", ...pending },
      select: { id: true, role: true },
    });
  }

  /** The caller's member profile, or 404 when the account is not a member. */
  private async loadMember(userId: string): Promise<MemberProfile> {
    const row = await this.prisma.user.findUnique({ where: { id: userId }, select: MEMBER_SELECT });
    if (!row?.phone || !row.riderProfile) {
      throw new ApiException("NOT_FOUND", "This account is not a member.");
    }
    return toMemberProfile(row);
  }

  /** One of the caller's registrations. */
  private async loadRegistration(
    userId: string,
    registrationId: string,
  ): Promise<MemberRegistration> {
    const row = await this.prisma.motorcycleRider.findFirst({
      where: { id: registrationId, riderUserId: userId },
      select: REGISTRATION_SELECT,
    });
    if (!row) {
      throw new ApiException("REGISTRATION_NOT_FOUND");
    }
    return toMemberRegistration(row);
  }

  /**
   * Turn a unique-constraint race into the right answer.
   *
   * The checks above find almost every duplicate first. Two requests at the
   * same moment can both pass them; the database's unique indexes then stop
   * the second, and this maps that to the same error the check would give.
   */
  private async withUniqueErrors<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const detail = JSON.stringify(error.meta ?? {});
        if (detail.includes("phone")) throw new ApiException("MEMBER_PHONE_TAKEN");
        throw new ApiException("MOTORCYCLE_ALREADY_REGISTERED");
      }
      throw error;
    }
  }
}

/** A new registration QR: the token for the member, the hash for the database. */
interface RegistrationQr {
  issued: IssuedQr;
  hash: string;
}

function newRegistrationQr(now = Date.now()): RegistrationQr {
  const token = newOpaqueToken();
  return {
    issued: { token, expiresAt: new Date(now + REGISTRATION_QR_TTL_MS) },
    hash: hashOpaqueToken(token),
  };
}
