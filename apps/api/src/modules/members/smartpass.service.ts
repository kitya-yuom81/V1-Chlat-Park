import { createHmac, timingSafeEqual } from "node:crypto";

import { Injectable } from "@nestjs/common";
import type { SmartPass } from "@chlat/contracts";

import type { ActorContext } from "../../common/auth/actor.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { getEnv } from "../../config/env.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { AuditService } from "../audit/audit.service.js";
import { MOTORCYCLE_SELECT, toMotorcycle } from "./member.mapper.js";

/** The SmartPass format version, the first part of every payload. */
const PREFIX = "SP1";

/** The signature kept in the QR: 32 base64url characters = 192 bits. */
const MAC_LENGTH = 32;

/** `SP1.<authorizationId>.<version>.<mac>` */
const PAYLOAD =
  /^SP1\.([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(\d{1,9})\.([A-Za-z0-9_-]{32})$/;

/** What a valid SmartPass names: one authorization, at one version. */
export interface SmartPassClaim {
  registrationId: string;
  version: number;
}

/**
 * The member's SmartPass (ADR-014 §3).
 *
 * One SmartPass per **approved** rider–motorcycle authorization. The QR is
 * `SP1.<authorizationId>.<version>.<mac>`, where the MAC is
 * `HMAC-SHA256(SMARTPASS_SECRET, "SP1.<id>.<version>")`.
 *
 * **The QR stays the same until the member taps "Change QR".** That is why it
 * is *signed*, not stored: the server computes the same payload every time it
 * is asked, and nothing secret sits in the database. "Change QR" adds 1 to
 * `motorcycle_riders.smartPassVersion`, so every older QR — a screenshot, a
 * photo someone took — stops working at once.
 *
 * The signature only proves the server made the QR. Whether the QR still
 * opens a session (the version is current, the authorization is approved,
 * the rider is active) is checked against the database at every scan.
 */
@Injectable()
export class SmartPassService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** The QR payload for an authorization at a version. */
  payload(registrationId: string, version: number): string {
    const body = `${PREFIX}.${registrationId}.${version}`;
    return `${body}.${mac(body)}`;
  }

  /**
   * Read a scanned payload.
   *
   * @returns the authorization and version it names, or `null` when it is not
   *          a SmartPass this server signed (wrong shape, wrong signature).
   */
  verify(payload: string): SmartPassClaim | null {
    const match = PAYLOAD.exec(payload.trim());
    if (!match) return null;

    const [, registrationId, versionText, given] = match as unknown as [
      string,
      string,
      string,
      string,
    ];
    const expected = mac(`${PREFIX}.${registrationId}.${versionText}`);

    const a = Buffer.from(given, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) return null;

    return { registrationId: registrationId.toLowerCase(), version: Number(versionText) };
  }

  /**
   * `GET /members/me/smartpass` — one SmartPass per motorcycle the member
   * rides or is waiting to ride. A pending one is the same QR: its first scan
   * at the gate takes the guard to the approval screen.
   */
  async list(actor: ActorContext): Promise<{ data: SmartPass[] }> {
    const rows = await this.prisma.motorcycleRider.findMany({
      where: { riderUserId: actor.userId, status: { in: ["PENDING", "APPROVED"] } },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        status: true,
        smartPassVersion: true,
        smartPassIssuedAt: true,
        reviewedAt: true,
        createdAt: true,
        motorcycle: { select: MOTORCYCLE_SELECT },
      },
    });

    return {
      data: rows.map((row) => ({
        registrationId: row.id,
        motorcycle: toMotorcycle(row.motorcycle),
        qrPayload: this.payload(row.id, row.smartPassVersion),
        issuedAt: row.smartPassIssuedAt ?? row.reviewedAt ?? row.createdAt,
        approved: row.status === "APPROVED",
      })),
    };
  }

  /**
   * `POST /members/me/smartpass/{id}/change` — "Change QR".
   *
   * @throws {ApiException} `REGISTRATION_NOT_FOUND` when it is not the
   *         caller's; `SCAN_MOTORCYCLE_NOT_VERIFIED` when it is not approved
   *         (there is no SmartPass to change yet).
   */
  async change(actor: ActorContext, registrationId: string): Promise<SmartPass> {
    const now = new Date();
    const changed = await this.prisma.motorcycleRider.updateMany({
      where: {
        id: registrationId,
        riderUserId: actor.userId,
        status: { in: ["PENDING", "APPROVED"] },
      },
      data: { smartPassVersion: { increment: 1 }, smartPassIssuedAt: now },
    });

    if (changed.count === 0) {
      const exists = await this.prisma.motorcycleRider.findFirst({
        where: { id: registrationId, riderUserId: actor.userId },
        select: { id: true },
      });
      throw new ApiException(exists ? "SCAN_MOTORCYCLE_NOT_VERIFIED" : "REGISTRATION_NOT_FOUND");
    }

    const row = await this.prisma.motorcycleRider.findUniqueOrThrow({
      where: { id: registrationId },
      select: {
        id: true,
        status: true,
        smartPassVersion: true,
        motorcycle: { select: MOTORCYCLE_SELECT },
      },
    });

    // The version is not a secret, but the payload is a credential: it never
    // goes into the audit trail.
    await this.audit.write({
      action: "member.smartpass_changed",
      entityType: "motorcycle_rider",
      entityId: registrationId,
      actorUserId: actor.userId,
      metadata: { version: row.smartPassVersion },
    });

    return {
      registrationId: row.id,
      motorcycle: toMotorcycle(row.motorcycle),
      qrPayload: this.payload(row.id, row.smartPassVersion),
      issuedAt: now,
      approved: row.status === "APPROVED",
    };
  }
}

/** The SmartPass signature of a payload body. */
function mac(body: string): string {
  return createHmac("sha256", getEnv().SMARTPASS_SECRET)
    .update(body, "utf8")
    .digest("base64url")
    .slice(0, MAC_LENGTH);
}
