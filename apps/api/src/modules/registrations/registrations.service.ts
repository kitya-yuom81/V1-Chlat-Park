import { readFile } from "node:fs/promises";

import { Injectable } from "@nestjs/common";
import {
  normalizePlateOrNull,
  type ApproveRegistrationRequest,
  type ListRegistrationsQuery,
  type RegistrationRequest,
  type RejectRegistrationRequest,
} from "@chlat/contracts";

import type { ActorContext } from "../../common/auth/actor.js";
import { hashOpaqueToken } from "../../common/crypto/opaque-token.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { decodeKeysetCursor, encodeKeysetCursor } from "../../common/pagination/keyset-cursor.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { AuditService } from "../audit/audit.service.js";
import {
  MEMBER_SELECT,
  MOTORCYCLE_SELECT,
  toMemberProfile,
  toMotorcycle,
} from "../members/member.mapper.js";
import { PhotoStorageService } from "../members/photo-storage.service.js";
import { SmartPassService } from "../members/smartpass.service.js";

/** The columns a registration request needs: the authorization, the member, the motorcycle. */
const REQUEST_SELECT = {
  id: true,
  role: true,
  status: true,
  createdAt: true,
  rider: { select: MEMBER_SELECT },
  motorcycle: { select: MOTORCYCLE_SELECT },
} as const satisfies Prisma.MotorcycleRiderSelect;

type RequestRow = Prisma.MotorcycleRiderGetPayload<{ select: typeof REQUEST_SELECT }>;

/** A photo the guard is shown: the bytes and their type. */
export interface ReviewPhoto {
  bytes: Buffer;
  contentType: "image/jpeg" | "image/png";
}

/**
 * The guard's registration review (ADR-014 §2, Figma guard "Registration
 * Requests" and "Registration Verification").
 *
 * A member's motorcycle starts `PENDING`. The member shows the registration
 * QR at a gate; the guard scans it (or picks the request from the list),
 * compares the person and the motorcycle with their photos and the plate,
 * ticks the three checks, and approves — or rejects with a reason the member
 * sees. Approval is what gives the member a SmartPass.
 *
 * The request is not tied to a site: a member may verify at any gate. The
 * guard names the site they work at (`siteId`), `SiteScopeGuard` checks they
 * are assigned to it, and the decision records it.
 */
@Injectable()
export class RegistrationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly photos: PhotoStorageService,
    private readonly smartPasses: SmartPassService,
  ) {}

  /**
   * `GET /registrations` — oldest first, so the member who waited longest is
   * at the top. `search` matches the member's name or the plate.
   */
  async list(query: ListRegistrationsQuery): Promise<{
    data: RegistrationRequest[];
    page: { nextCursor: string | null; hasMore: boolean };
  }> {
    const plate = query.search ? normalizePlateOrNull(query.search) : null;

    const where: Prisma.MotorcycleRiderWhereInput = {
      status: query.status,
      ...(query.search
        ? {
            OR: [
              {
                rider: {
                  riderProfile: { fullName: { contains: query.search, mode: "insensitive" } },
                },
              },
              ...(plate ? [{ motorcycle: { plateIdNormalized: { contains: plate } } }] : []),
            ],
          }
        : {}),
    };

    const cursor = query.cursor ? decodeKeysetCursor(query.cursor) : null;
    const rows = await this.prisma.motorcycleRider.findMany({
      where: cursor
        ? {
            AND: [
              where,
              {
                OR: [
                  { createdAt: { gt: cursor.createdAt } },
                  { createdAt: cursor.createdAt, id: { gt: cursor.id } },
                ],
              },
            ],
          }
        : where,
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: query.limit + 1,
      select: REQUEST_SELECT,
    });

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page.at(-1);

    return {
      data: page.map(toRegistrationRequest),
      page: { nextCursor: hasMore && last ? encodeKeysetCursor(last) : null, hasMore },
    };
  }

  /**
   * `POST /registrations/scan` — the member's registration QR.
   *
   * @throws {ApiException} `SCAN_QR_INVALID` for a QR that is not a live
   *         registration QR (unknown, or already reviewed — a review uses it
   *         up); `SCAN_QR_EXPIRED` when it ran out (the member asks for a new
   *         one in the app).
   */
  async scan(qrToken: string): Promise<RegistrationRequest> {
    // One QR from the first day: a member's SmartPass opens the same review.
    const pass = this.smartPasses.verify(qrToken);
    if (pass) {
      const row = await this.prisma.motorcycleRider.findUnique({
        where: { id: pass.registrationId },
        select: { ...REQUEST_SELECT, smartPassVersion: true },
      });
      if (!row || row.status !== "PENDING") {
        throw new ApiException("SCAN_QR_INVALID");
      }
      if (row.smartPassVersion !== pass.version) {
        throw new ApiException("SCAN_QR_EXPIRED");
      }
      return toRegistrationRequest(row);
    }

    const row = await this.prisma.motorcycleRider.findUnique({
      where: { registrationTokenHash: hashOpaqueToken(qrToken) },
      select: { ...REQUEST_SELECT, registrationExpiresAt: true },
    });

    if (!row || row.status !== "PENDING") {
      throw new ApiException("SCAN_QR_INVALID");
    }
    if (!row.registrationExpiresAt || row.registrationExpiresAt <= new Date()) {
      throw new ApiException("SCAN_QR_EXPIRED");
    }

    return toRegistrationRequest(row);
  }

  /** `GET /registrations/{id}`. */
  async get(registrationId: string): Promise<RegistrationRequest> {
    return toRegistrationRequest(await this.load(registrationId));
  }

  /**
   * `GET /registrations/{id}/photos/{kind}` — the member's or the
   * motorcycle's photo, for the guard comparing them.
   *
   * Every view is written to the audit trail: the photos are personal data,
   * and who looked at them must be answerable.
   */
  async photo(
    actor: ActorContext,
    siteId: string,
    registrationId: string,
    kind: "rider" | "motorcycle",
  ): Promise<ReviewPhoto> {
    const row = await this.prisma.motorcycleRider.findUnique({
      where: { id: registrationId },
      select: {
        rider: { select: { riderProfile: { select: { photoKey: true } } } },
        motorcycle: { select: { photoKey: true } },
      },
    });
    if (!row) {
      throw new ApiException("REGISTRATION_NOT_FOUND");
    }

    const key = kind === "rider" ? row.rider.riderProfile?.photoKey : row.motorcycle.photoKey;
    if (!key) {
      throw new ApiException("NOT_FOUND", "No photo was uploaded.");
    }

    let bytes: Buffer;
    try {
      bytes = await readFile(this.photos.pathOf(key));
    } catch {
      throw new ApiException("NOT_FOUND", "No photo was uploaded.");
    }

    await this.audit.writeSafely({
      action: "registration.photo_viewed",
      entityType: "motorcycle_rider",
      entityId: registrationId,
      actorUserId: actor.userId,
      siteId,
      metadata: { kind },
    });

    return { bytes, contentType: key.endsWith(".png") ? "image/png" : "image/jpeg" };
  }

  /**
   * `POST /registrations/{id}/approve`.
   *
   * The contract already insists on the three ticks. Here: the request must
   * still be `PENDING` (two guards cannot both decide), and both photos must
   * exist — the checks compare the person and the motorcycle with them.
   * Approval uses up the registration QR and starts the SmartPass.
   */
  async approve(
    actor: ActorContext,
    registrationId: string,
    input: ApproveRegistrationRequest,
  ): Promise<RegistrationRequest> {
    const current = await this.load(registrationId);

    const missing = [
      ...(current.rider.riderProfile?.photoKey ? [] : ["rider"]),
      ...(current.motorcycle.photoKey ? [] : ["motorcycle"]),
    ];
    if (current.status === "PENDING" && missing.length > 0) {
      throw new ApiException(
        "VALIDATION_FAILED",
        "The member has not uploaded every photo the checks need.",
        missing.map((kind) => ({
          path: `photos.${kind}`,
          code: "photo_missing",
          message: `The ${kind} photo is missing`,
        })),
      );
    }

    return this.decide(actor, registrationId, input.siteId, {
      data: { status: "APPROVED", smartPassIssuedAt: new Date() },
      action: "registration.approved",
      metadata: { checklist: input.checklist, ...(input.note ? { note: input.note } : {}) },
    });
  }

  /** `POST /registrations/{id}/reject` — the reason is shown to the member. */
  async reject(
    actor: ActorContext,
    registrationId: string,
    input: RejectRegistrationRequest,
  ): Promise<RegistrationRequest> {
    return this.decide(actor, registrationId, input.siteId, {
      data: { status: "REJECTED", rejectionReason: input.reason },
      action: "registration.rejected",
      metadata: { reason: input.reason },
    });
  }

  // -------------------------------------------------------------------------

  /**
   * Record a decision, atomically.
   *
   * The update only matches a row that is **still** `PENDING`, so a second
   * guard deciding at the same moment gets `REGISTRATION_ALREADY_REVIEWED`
   * instead of overwriting the first decision. The registration QR is wiped
   * in the same update: it cannot be scanned again.
   */
  private async decide(
    actor: ActorContext,
    registrationId: string,
    siteId: string,
    decision: {
      data: Prisma.MotorcycleRiderUpdateManyMutationInput;
      action: string;
      metadata: Prisma.InputJsonObject;
    },
  ): Promise<RegistrationRequest> {
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.motorcycleRider.updateMany({
        where: { id: registrationId, status: "PENDING" },
        data: {
          ...decision.data,
          reviewedByGuardId: actor.guardProfileId,
          reviewedAtSiteId: siteId,
          reviewedAt: new Date(),
          registrationTokenHash: null,
          registrationExpiresAt: null,
        },
      });

      if (updated.count === 0) {
        const exists = await tx.motorcycleRider.findUnique({
          where: { id: registrationId },
          select: { id: true },
        });
        throw new ApiException(exists ? "REGISTRATION_ALREADY_REVIEWED" : "REGISTRATION_NOT_FOUND");
      }

      await this.audit.write(
        {
          action: decision.action,
          entityType: "motorcycle_rider",
          entityId: registrationId,
          actorUserId: actor.userId,
          siteId,
          metadata: decision.metadata,
        },
        tx,
      );
    });

    return this.get(registrationId);
  }

  /** One request, with the photo keys the approval checks need. */
  private async load(registrationId: string) {
    const row = await this.prisma.motorcycleRider.findUnique({
      where: { id: registrationId },
      select: REQUEST_SELECT,
    });
    if (!row) {
      throw new ApiException("REGISTRATION_NOT_FOUND");
    }
    return row;
  }
}

/** A database row → the contract's `RegistrationRequest`. Photo keys never leave. */
function toRegistrationRequest(row: RequestRow): RegistrationRequest {
  return {
    id: row.id,
    role: row.role,
    status: row.status,
    member: toMemberProfile(row.rider),
    motorcycle: toMotorcycle(row.motorcycle),
    submittedAt: row.createdAt,
  };
}
