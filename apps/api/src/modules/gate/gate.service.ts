import { Injectable } from "@nestjs/common";
import type {
  ApproveExitRequest,
  EntryScanResult,
  ExitScanResult,
  GateActivity,
  GateList,
  GateListItem,
  GateListView,
  GateRider,
  GateScanRequest,
  GateToday,
  ParkingSession,
} from "@chlat/contracts";

import type { ActorContext } from "../../common/auth/actor.js";
import { hashOpaqueToken } from "../../common/crypto/opaque-token.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { AuditService } from "../audit/audit.service.js";
import { MOTORCYCLE_SELECT, toMotorcycle } from "../members/member.mapper.js";
import { SmartPassService } from "../members/smartpass.service.js";
import { PaymentsService } from "../payments/payments.service.js";
import {
  assertTransition,
  OPEN_SESSION_STATUSES,
} from "../parking-sessions/session-state-machine.js";
import { SESSION_SELECT, toParkingSession } from "../parking-sessions/session.mapper.js";
import { durationMinutes } from "../pricing/fee-calculator.js";
import { startOfLocalDay } from "./local-day.js";

/** What an exit check needs: the pass, its payment, the session and who rode. */
const EXIT_PASS_SELECT = {
  id: true,
  expiresAt: true,
  usedAt: true,
  revokedAt: true,
  payment: { select: { id: true, status: true, amountMinor: true, currency: true } },
  session: {
    select: {
      ...SESSION_SELECT,
      riderUserId: true,
      motorcycleId: true,
      rider: { select: { riderProfile: { select: { fullName: true, photoKey: true } } } },
      motorcycle: { select: MOTORCYCLE_SELECT },
    },
  },
} as const;

/** Where a session is still open: the motorcycle is inside. */
const INSIDE = ["ACTIVE", "EXIT_PENDING"] as const;

/**
 * The gate: what happens when a guard scans a rider's QR (ADR-014 §3–§5).
 *
 * - **Day 10:** the entry scan of a member's **SmartPass** — the session opens
 *   straight away (`ACTIVE`).
 * - **Day 11:** the entry scan of a guest's entry QR, and the guard's
 *   check-in confirmation after comparing the plate.
 * - **Day 12:** the exit scan of an exit pass and the guard's exit approval.
 * - **Day 16:** today at the site, for the guard dashboard.
 * - **Day 19:** one QR for entry and exit — the exit scan also takes the
 *   member's SmartPass and the guest's QR, and records the exit pass itself.
 *
 * Every refusal is one of the tablet's security states (`SCAN_*`), so the
 * guard's screen can say exactly what is wrong.
 */
@Injectable()
export class GateService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly smartPasses: SmartPassService,
    private readonly payments: PaymentsService,
  ) {}

  /**
   * `GET /gate/today` — the guard dashboard: today at one site, in the site's
   * time zone. Counts only; the activity list shows the plate and a member's
   * name, which the guard sees at the gate anyway.
   */
  async today(siteId: string, now: Date = new Date()): Promise<GateToday> {
    const site = await this.prisma.parkingSite.findUnique({
      where: { id: siteId },
      select: { timezone: true },
    });
    if (!site) {
      throw new ApiException("NOT_FOUND", "Unknown parking site.");
    }
    const { date, start } = startOfLocalDay(now, site.timezone);

    const activitySelect = {
      plateIdOriginal: true,
      plateProvince: true,
      entryMethod: true,
      entryAt: true,
      exitAt: true,
      rider: { select: { riderProfile: { select: { fullName: true } } } },
    } as const;

    const [entries, exits, parked, waitingGuests, pendingRegistrations, entered, left] =
      await Promise.all([
        this.prisma.parkingSession.count({ where: { siteId, entryAt: { gte: start } } }),
        this.prisma.parkingSession.count({
          where: { siteId, status: "COMPLETED", exitAt: { gte: start } },
        }),
        this.prisma.parkingSession.count({
          where: { siteId, status: { in: ["ACTIVE", "EXIT_PENDING"] } },
        }),
        // Only guests whose entry QR can still be scanned: a guest who gave up
        // (the QR ran out) is not waiting at the gate.
        this.prisma.parkingSession.count({
          where: {
            siteId,
            status: "PENDING_CLAIM",
            entryMethod: "GUEST_QR",
            entryClaims: { some: { claimedAt: null, revokedAt: null, expiresAt: { gt: now } } },
          },
        }),
        this.prisma.motorcycleRider.count({ where: { status: "PENDING" } }),
        this.prisma.parkingSession.findMany({
          where: { siteId, entryAt: { gte: start } },
          orderBy: { entryAt: "desc" },
          take: 8,
          select: activitySelect,
        }),
        this.prisma.parkingSession.findMany({
          where: { siteId, status: "COMPLETED", exitAt: { gte: start } },
          orderBy: { exitAt: "desc" },
          take: 8,
          select: activitySelect,
        }),
      ]);

    type Row = (typeof entered)[number];
    const line = (kind: GateActivity["kind"], row: Row, at: Date): GateActivity => ({
      kind,
      at,
      plateIdOriginal: row.plateIdOriginal,
      plateProvince: row.plateProvince,
      entryMethod: row.entryMethod,
      riderName: row.rider?.riderProfile?.fullName ?? null,
    });
    const recent = [
      ...entered.flatMap((row) => (row.entryAt ? [line("ENTRY", row, row.entryAt)] : [])),
      ...left.flatMap((row) => (row.exitAt ? [line("EXIT", row, row.exitAt)] : [])),
    ]
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, 8);

    return { siteId, date, entries, exits, parked, waitingGuests, pendingRegistrations, recent };
  }

  /**
   * `GET /gate/list` — the lists behind the dashboard numbers, plates only.
   *
   * - `inside`: every motorcycle inside now, oldest first, and whether its
   *   fee is settled (at most 300).
   * - `waiting`: guests who made an entry QR in the last 24 hours and have
   *   not been checked in, newest first, and whether the QR is still live
   *   (at most 100).
   */
  async list(siteId: string, view: GateListView, now: Date = new Date()): Promise<GateList> {
    const kindOf = (method: string): GateListItem["kind"] =>
      method === "SMARTPASS" ? "MEMBER" : method === "GUEST_QR" ? "GUEST" : "OTHER";

    if (view === "waiting") {
      const rows = await this.prisma.parkingSession.findMany({
        where: {
          siteId,
          status: "PENDING_CLAIM",
          entryMethod: "GUEST_QR",
          createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          plateIdOriginal: true,
          plateProvince: true,
          entryMethod: true,
          createdAt: true,
          entryClaims: {
            where: { claimedAt: null, revokedAt: null, expiresAt: { gt: now } },
            select: { id: true },
            take: 1,
          },
        },
      });
      return {
        view,
        data: rows.map((row) => ({
          sessionId: row.id,
          plateIdOriginal: row.plateIdOriginal,
          plateProvince: row.plateProvince,
          kind: kindOf(row.entryMethod),
          at: row.createdAt,
          paid: false,
          qrLive: row.entryClaims.length > 0,
        })),
      };
    }

    const rows = await this.prisma.parkingSession.findMany({
      where: { siteId, status: { in: [...INSIDE] } },
      orderBy: { entryAt: "asc" },
      take: 300,
      select: {
        id: true,
        plateIdOriginal: true,
        plateProvince: true,
        entryMethod: true,
        entryAt: true,
        createdAt: true,
        payments: {
          where: { status: { in: ["PAID", "EXEMPT"] } },
          select: { id: true },
          take: 1,
        },
      },
    });
    return {
      view,
      data: rows.map((row) => ({
        sessionId: row.id,
        plateIdOriginal: row.plateIdOriginal,
        plateProvince: row.plateProvince,
        kind: kindOf(row.entryMethod),
        at: row.entryAt ?? row.createdAt,
        paid: row.payments.length > 0,
        qrLive: false,
      })),
    };
  }

  /**
   * `POST /gate/entry/scan` — a member's SmartPass (`SP1.…`) or a guest's
   * entry QR (an opaque 43-character token).
   */
  async scanEntry(actor: ActorContext, input: GateScanRequest): Promise<EntryScanResult> {
    const payload = input.qrPayload.trim();
    return payload.startsWith("SP1.")
      ? this.scanSmartPass(actor, input.siteId, payload)
      : this.scanGuestEntry(input.siteId, payload);
  }

  /**
   * A member's SmartPass. The checks run in this order, and the first that fails
   * is the answer:
   *
   * | Check | Refusal |
   * |---|---|
   * | Signed by this server | `SCAN_QR_INVALID` |
   * | The authorization exists | `SCAN_QR_INVALID` |
   * | The current version (not replaced by "Change QR") | `SCAN_QR_EXPIRED` |
   * | Approved by a guard | `SCAN_MOTORCYCLE_NOT_VERIFIED` (pending) or `SCAN_RIDER_NOT_AUTHORIZED` (rejected, revoked) |
   * | The rider's account is active | `SCAN_RIDER_NOT_AUTHORIZED` |
   * | The motorcycle is not parked already | `SCAN_ALREADY_CHECKED_IN` |
   *
   * Then one transaction opens the session — `ACTIVE`, `entryAt` now, the
   * price version in force frozen on it, `entryMethod = SMARTPASS` — and
   * writes its audit row. The guard still looks at the motorcycle and
   * compares it with what the screen shows.
   */
  private async scanSmartPass(
    actor: ActorContext,
    siteId: string,
    payload: string,
  ): Promise<EntryScanResult> {
    const input = { siteId };
    const claim = this.smartPasses.verify(payload);
    if (!claim) {
      throw new ApiException("SCAN_QR_INVALID");
    }

    return this.prisma.$transaction(async (tx) => {
      const authorization = await tx.motorcycleRider.findUnique({
        where: { id: claim.registrationId },
        select: {
          id: true,
          status: true,
          smartPassVersion: true,
          riderUserId: true,
          rider: {
            select: {
              status: true,
              riderProfile: { select: { fullName: true, photoKey: true } },
            },
          },
          motorcycle: {
            select: {
              ...MOTORCYCLE_SELECT,
              plateIdNormalized: true,
              plateDigest: true,
            },
          },
        },
      });

      if (!authorization) {
        throw new ApiException("SCAN_QR_INVALID");
      }
      if (authorization.smartPassVersion !== claim.version) {
        throw new ApiException(
          "SCAN_QR_EXPIRED",
          "This SmartPass was replaced. Ask the rider to open the current one.",
        );
      }
      if (authorization.status === "PENDING") {
        throw new ApiException("SCAN_MOTORCYCLE_NOT_VERIFIED");
      }
      if (authorization.status !== "APPROVED") {
        throw new ApiException("SCAN_RIDER_NOT_AUTHORIZED");
      }
      if (authorization.rider.status !== "active" || !authorization.rider.riderProfile) {
        throw new ApiException("SCAN_RIDER_NOT_AUTHORIZED");
      }

      const site = await tx.parkingSite.findUnique({
        where: { id: input.siteId },
        select: { id: true, status: true },
      });
      if (!site) {
        throw new ApiException("PARK_SITE_NOT_FOUND");
      }
      if (site.status !== "active") {
        throw new ApiException("PARK_INVALID_TRANSITION", "The site is deactivated.", {
          reason: "site-deactivated",
        });
      }

      const motorcycle = authorization.motorcycle;

      // Two scans of the same bike at the same instant (two gates, a double
      // tap) must not open two sessions. The first lock is the one the guard's
      // typed entry takes (Day 6) for this site + plate; the second covers the
      // same motorcycle at another site.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${site.id}:${motorcycle.plateProvince}:${motorcycle.plateIdNormalized}`}, 0))`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`motorcycle:${motorcycle.id}`}, 0))`;

      // A motorcycle is in one place at a time: an open session anywhere
      // blocks a new one, and so does an open typed-plate session here.
      const open = await tx.parkingSession.findFirst({
        where: {
          status: { in: [...OPEN_SESSION_STATUSES] },
          OR: [
            { motorcycleId: motorcycle.id },
            {
              siteId: site.id,
              plateProvince: motorcycle.plateProvince,
              plateIdNormalized: motorcycle.plateIdNormalized,
            },
          ],
        },
        select: { id: true, siteId: true },
      });
      if (open) {
        // The session id is only shown for this site: another site's session
        // is outside the guard's scope.
        throw new ApiException(
          "SCAN_ALREADY_CHECKED_IN",
          undefined,
          open.siteId === site.id ? { sessionId: open.id } : undefined,
        );
      }

      const policy = await tx.pricingPolicy.findFirst({
        where: { siteId: site.id, isActive: true, effectiveFrom: { lte: new Date() } },
        orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }],
        select: { id: true, version: true },
      });
      if (!policy) {
        throw new ApiException(
          "PARK_INVALID_TRANSITION",
          "The site has no pricing policy in force, so it cannot open a session.",
          { reason: "no-pricing-policy" },
        );
      }

      const session = await tx.parkingSession.create({
        data: {
          siteId: site.id,
          plateIdOriginal: motorcycle.plateIdOriginal,
          plateProvince: motorcycle.plateProvince,
          plateIdNormalized: motorcycle.plateIdNormalized,
          plateDigest: motorcycle.plateDigest,
          riderUserId: authorization.riderUserId,
          motorcycleId: motorcycle.id,
          entryMethod: "SMARTPASS",
          status: "ACTIVE",
          entryAt: new Date(),
          pricingPolicyId: policy.id,
          pricingPolicyVersion: policy.version,
          createdByGuardId: actor.guardProfileId,
        },
        select: SESSION_SELECT,
      });

      // No plate and no QR payload in the audit row: the ids lead to both.
      await this.audit.write(
        {
          action: "session.created",
          entityType: "parking_session",
          entityId: session.id,
          siteId: site.id,
          actorUserId: actor.userId,
          metadata: {
            entryMethod: "SMARTPASS",
            registrationId: authorization.id,
            pricingPolicyVersion: policy.version,
          },
        },
        tx,
      );

      return {
        kind: "SMARTPASS" as const,
        session: toParkingSession(session, new Map()),
        rider: {
          kind: "MEMBER" as const,
          fullName: authorization.rider.riderProfile.fullName,
          hasPhoto: authorization.rider.riderProfile.photoKey !== null,
          registrationId: authorization.id,
        },
        motorcycle: toMotorcycle(motorcycle),
      };
    });
  }

  /**
   * A guest's entry QR. Nothing changes yet: the guard sees the plate the
   * guest typed, compares it with the motorcycle, and confirms
   * (`confirmGuestEntry`).
   *
   * | Check | Refusal |
   * |---|---|
   * | A guest entry QR this server issued, not replaced | `SCAN_QR_INVALID` |
   * | For this site (a QR for another site is not valid here) | `SCAN_QR_INVALID` |
   * | Not used yet, the session still waiting | `SCAN_ALREADY_CHECKED_IN` |
   * | Not expired | `SCAN_QR_EXPIRED` (the guest gets a new one on their page) |
   */
  private async scanGuestEntry(siteId: string, payload: string): Promise<EntryScanResult> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(payload)) {
      throw new ApiException("SCAN_QR_INVALID");
    }

    const claim = await this.prisma.entryClaim.findUnique({
      where: { claimTokenHash: hashOpaqueToken(payload) },
      select: {
        expiresAt: true,
        claimedAt: true,
        revokedAt: true,
        session: { select: { ...SESSION_SELECT, entryMethod: true } },
      },
    });

    if (!claim || claim.revokedAt || claim.session.entryMethod !== "GUEST_QR") {
      throw new ApiException("SCAN_QR_INVALID");
    }
    if (claim.session.siteId !== siteId) {
      throw new ApiException("SCAN_QR_INVALID", "This QR code is for another parking site.");
    }
    if (claim.claimedAt || claim.session.status !== "PENDING_CLAIM") {
      throw new ApiException("SCAN_ALREADY_CHECKED_IN");
    }
    if (claim.expiresAt <= new Date()) {
      throw new ApiException("SCAN_QR_EXPIRED");
    }

    return {
      kind: "GUEST",
      session: toParkingSession(claim.session, new Map()),
      rider: { kind: "GUEST", fullName: null, hasPhoto: false, registrationId: null },
    };
  }

  /**
   * `POST /gate/entry/guest/{sessionId}/confirm` — the guard compared the
   * plate; the guest is checked in.
   *
   * One transaction: the live entry QR is used up, the session becomes
   * `ACTIVE` with `entryAt = now` (the fee clock starts) and the checking-in
   * guard is recorded, and the audit row is written. The update only matches
   * a session that is **still** waiting, so two guards confirming at once
   * cannot both win. `SiteScopeGuard` has already checked the session's site
   * is one of the guard's.
   */
  async confirmGuestEntry(actor: ActorContext, sessionId: string): Promise<ParkingSession> {
    return this.prisma.$transaction(async (tx) => {
      const session = await tx.parkingSession.findUnique({
        where: { id: sessionId },
        select: { status: true, entryMethod: true, siteId: true },
      });
      if (!session) {
        throw new ApiException("PARK_SESSION_NOT_FOUND");
      }
      if (session.entryMethod !== "GUEST_QR") {
        throw new ApiException("SCAN_QR_INVALID", "This session was not opened by a guest QR.");
      }
      if (session.status === "ACTIVE" || session.status === "EXIT_PENDING") {
        throw new ApiException("SCAN_ALREADY_CHECKED_IN");
      }
      assertTransition(session.status, "ACTIVE");

      const now = new Date();
      const used = await tx.entryClaim.updateMany({
        where: { sessionId, claimedAt: null, revokedAt: null, expiresAt: { gt: now } },
        data: { claimedAt: now },
      });
      if (used.count === 0) {
        throw new ApiException("SCAN_QR_EXPIRED");
      }

      const activated = await tx.parkingSession.updateMany({
        where: { id: sessionId, status: "PENDING_CLAIM" },
        data: {
          status: "ACTIVE",
          entryAt: now,
          createdByGuardId: actor.guardProfileId,
          rowVersion: { increment: 1 },
        },
      });
      if (activated.count !== 1) {
        throw new ApiException("SCAN_ALREADY_CHECKED_IN");
      }

      await this.audit.write(
        {
          action: "session.activated",
          entityType: "parking_session",
          entityId: sessionId,
          siteId: session.siteId,
          actorUserId: actor.userId,
          metadata: { trigger: "guest_qr" },
        },
        tx,
      );

      const row = await tx.parkingSession.findUniqueOrThrow({
        where: { id: sessionId },
        select: SESSION_SELECT,
      });
      return toParkingSession(row, new Map());
    });
  }

  /**
   * `POST /gate/exit/scan` — the rider shows the **same QR as at the entry**.
   * Nothing changes yet: the guard sees the rider (a member's photo too), the
   * motorcycle, how long they stayed, the fee and the payment, checks the
   * person and the motorcycle, then approves (`approveExit`).
   *
   * Three kinds of QR are accepted:
   *
   * - a member's **SmartPass** (`SP1.…`) — the motorcycle's open session here;
   * - a guest's **QR** — valid from check-in until check-out;
   * - an **exit pass** from an older phone page (Day 12), checked as before.
   *
   * For the first two, a settled fee records an exit pass on the spot
   * (`PaymentsService.createExitPass`); the approval names it. An unpaid fee
   * is refused before anything is recorded.
   */
  async scanExit(actor: ActorContext, input: GateScanRequest): Promise<ExitScanResult> {
    const payload = input.qrPayload.trim();
    if (payload.startsWith("SP1.")) {
      return this.scanExitSmartPass(actor, input.siteId, payload);
    }
    if (!/^[A-Za-z0-9_-]{43}$/.test(payload)) {
      throw new ApiException("SCAN_QR_INVALID");
    }

    const hash = hashOpaqueToken(payload);
    const pass = await this.prisma.exitPass.findUnique({
      where: { tokenHash: hash },
      select: EXIT_PASS_SELECT,
    });
    if (pass) {
      this.assertPassUsable(pass, input.siteId);
      return this.exitView(pass, await this.memberRider(pass.session));
    }
    return this.scanExitGuest(actor, input.siteId, hash);
  }

  /**
   * A member's SmartPass at the exit.
   *
   * | Check | Refusal |
   * |---|---|
   * | Signed by this server, the authorization exists | `SCAN_QR_INVALID` |
   * | The current version (not replaced by "Change QR") | `SCAN_QR_EXPIRED` |
   * | Still approved, the account active | `SCAN_RIDER_NOT_AUTHORIZED` |
   * | The motorcycle is parked **here** | `EXIT_NOT_ACTIVE` (not inside) or `SCAN_QR_INVALID` (another site) |
   * | The fee settled | `SCAN_UNPAID_FEE` / `EXIT_PAYMENT_PENDING` |
   *
   * The rider shown is the one whose SmartPass was scanned — for a shared
   * motorcycle, the person at the gate — so the guard compares that face.
   */
  private async scanExitSmartPass(
    actor: ActorContext,
    siteId: string,
    payload: string,
  ): Promise<ExitScanResult> {
    const claim = this.smartPasses.verify(payload);
    if (!claim) {
      throw new ApiException("SCAN_QR_INVALID");
    }
    const authorization = await this.prisma.motorcycleRider.findUnique({
      where: { id: claim.registrationId },
      select: {
        id: true,
        status: true,
        smartPassVersion: true,
        motorcycleId: true,
        rider: {
          select: { status: true, riderProfile: { select: { fullName: true, photoKey: true } } },
        },
      },
    });
    if (!authorization) {
      throw new ApiException("SCAN_QR_INVALID");
    }
    if (authorization.smartPassVersion !== claim.version) {
      throw new ApiException(
        "SCAN_QR_EXPIRED",
        "This SmartPass was replaced. Ask the rider to open the current one.",
      );
    }
    const profile = authorization.rider.riderProfile;
    if (
      authorization.status !== "APPROVED" ||
      authorization.rider.status !== "active" ||
      !profile
    ) {
      throw new ApiException("SCAN_RIDER_NOT_AUTHORIZED");
    }

    const session = await this.prisma.parkingSession.findFirst({
      where: { motorcycleId: authorization.motorcycleId, status: { in: [...INSIDE] } },
      select: { id: true, siteId: true },
    });
    if (!session) {
      throw new ApiException("EXIT_NOT_ACTIVE", "This motorcycle is not parked.");
    }
    if (session.siteId !== siteId) {
      throw new ApiException("SCAN_QR_INVALID", "This motorcycle is parked at another site.");
    }

    const pass = await this.recordExitPass(actor, session.id);
    return this.exitView(pass, {
      kind: "MEMBER",
      fullName: profile.fullName,
      hasPhoto: profile.photoKey !== null,
      registrationId: authorization.id,
    });
  }

  /**
   * A guest's QR at the exit: the one they showed at the entry (or its
   * replacement after "Get a new QR" or a recovery).
   *
   * | Check | Refusal |
   * |---|---|
   * | A guest QR this server issued | `SCAN_QR_INVALID` |
   * | For this site | `SCAN_QR_INVALID` |
   * | Checked in (not still waiting at the entry) | `EXIT_NOT_ACTIVE` |
   * | Not finished | `SCAN_ALREADY_CHECKED_OUT` |
   * | Not replaced (a recovery on another phone) | `SCAN_EXIT_PASS_LOST` |
   * | The fee settled | `SCAN_UNPAID_FEE` / `EXIT_PAYMENT_PENDING` |
   */
  private async scanExitGuest(
    actor: ActorContext,
    siteId: string,
    hash: string,
  ): Promise<ExitScanResult> {
    const claim = await this.prisma.entryClaim.findUnique({
      where: { claimTokenHash: hash },
      select: {
        claimedAt: true,
        revokedAt: true,
        session: { select: { id: true, siteId: true, status: true, entryMethod: true } },
      },
    });
    if (!claim || claim.session.entryMethod !== "GUEST_QR") {
      throw new ApiException("SCAN_QR_INVALID");
    }
    if (claim.session.siteId !== siteId) {
      throw new ApiException("SCAN_QR_INVALID", "This QR code is for another parking site.");
    }
    if (claim.session.status === "COMPLETED") {
      throw new ApiException("SCAN_ALREADY_CHECKED_OUT");
    }
    if (!claim.claimedAt) {
      throw new ApiException(
        "EXIT_NOT_ACTIVE",
        "This guest has not been checked in. Use Entry for this QR.",
      );
    }
    if (claim.revokedAt) {
      throw new ApiException(
        "SCAN_EXIT_PASS_LOST",
        "This QR was replaced. Ask the guest for the QR on their phone now.",
      );
    }
    if (!(INSIDE as readonly string[]).includes(claim.session.status)) {
      throw new ApiException("EXIT_NOT_ACTIVE");
    }

    const pass = await this.recordExitPass(actor, claim.session.id);
    return this.exitView(pass, {
      kind: "GUEST",
      fullName: null,
      hasPhoto: false,
      registrationId: null,
    });
  }

  /** Records the exit pass for a settled fee and reads it back for the guard. */
  private async recordExitPass(actor: ActorContext, sessionId: string) {
    const issued = await this.payments.createExitPass(sessionId, actor.userId);
    return this.prisma.exitPass.findUniqueOrThrow({
      where: { id: issued.id },
      select: EXIT_PASS_SELECT,
    });
  }

  /** The member who rode in, for an exit pass scanned from a phone page. */
  private async memberRider(session: {
    riderUserId: string | null;
    motorcycleId: string | null;
    rider: { riderProfile: { fullName: string; photoKey: string | null } | null } | null;
  }): Promise<GateRider> {
    const profile = session.rider?.riderProfile;
    if (!profile || !session.riderUserId || !session.motorcycleId) {
      return { kind: "GUEST", fullName: null, hasPhoto: false, registrationId: null };
    }
    const registration = await this.prisma.motorcycleRider.findFirst({
      where: { riderUserId: session.riderUserId, motorcycleId: session.motorcycleId },
      select: { id: true },
    });
    return {
      kind: "MEMBER",
      fullName: profile.fullName,
      hasPhoto: profile.photoKey !== null,
      registrationId: registration?.id ?? null,
    };
  }

  /** What the guard checks: the rider, the motorcycle, the stay, the fee, the payment. */
  private exitView(
    pass: {
      id: string;
      payment: { status: ExitScanResult["paymentStatus"]; amountMinor: number; currency: string };
      session: Parameters<typeof toParkingSession>[0] & {
        entryAt: Date | null;
        motorcycle: Parameters<typeof toMotorcycle>[0] | null;
      };
    },
    rider: GateRider,
  ): ExitScanResult {
    const session = pass.session;
    return {
      session: toParkingSession(session, new Map()),
      rider,
      motorcycle: session.motorcycle ? toMotorcycle(session.motorcycle) : null,
      durationMinutes: session.entryAt ? durationMinutes(session.entryAt, new Date()) : 0,
      fee: { amountMinor: pass.payment.amountMinor, currency: pass.payment.currency },
      paymentStatus: pass.payment.status,
      exitPassId: pass.id,
    };
  }

  /**
   * `POST /gate/exit/{sessionId}/approve` — the guard checked the motorcycle;
   * the rider leaves.
   *
   * One transaction: the exit pass is used up (only a pass that is **still**
   * unused matches, so a second approval gets `SCAN_ALREADY_CHECKED_OUT`),
   * the session goes `ACTIVE → EXIT_PENDING → COMPLETED` with `exitAt = now`,
   * the fee snapshot (the amount paid) and the guard, and the audit row is
   * written. When the motorcycle does not match, the guard does not approve.
   */
  async approveExit(
    actor: ActorContext,
    sessionId: string,
    input: ApproveExitRequest,
  ): Promise<ParkingSession> {
    return this.prisma.$transaction(async (tx) => {
      const pass = await tx.exitPass.findUnique({
        where: { id: input.exitPassId },
        select: EXIT_PASS_SELECT,
      });
      if (!pass || pass.session.id !== sessionId) {
        throw new ApiException("SCAN_QR_INVALID", "This exit pass is not for this session.");
      }
      this.assertPassUsable(pass, pass.session.siteId);

      const from = pass.session.status;
      if (from === "ACTIVE") assertTransition("ACTIVE", "EXIT_PENDING");
      assertTransition("EXIT_PENDING", "COMPLETED");

      const now = new Date();
      const used = await tx.exitPass.updateMany({
        where: { id: pass.id, usedAt: null, revokedAt: null },
        data: { usedAt: now, usedByGuardId: actor.guardProfileId },
      });
      if (used.count !== 1) {
        throw new ApiException("SCAN_ALREADY_CHECKED_OUT");
      }

      const completed = await tx.parkingSession.updateMany({
        where: { id: sessionId, status: { in: ["ACTIVE", "EXIT_PENDING"] } },
        data: {
          status: "COMPLETED",
          exitAt: now,
          feeAmountMinor: pass.payment.amountMinor,
          feeCurrency: pass.payment.currency,
          completedByGuardId: actor.guardProfileId,
          rowVersion: { increment: 1 },
        },
      });
      if (completed.count !== 1) {
        throw new ApiException("SCAN_ALREADY_CHECKED_OUT");
      }

      await this.audit.write(
        {
          action: "session.completed",
          entityType: "parking_session",
          entityId: sessionId,
          siteId: pass.session.siteId,
          actorUserId: actor.userId,
          metadata: {
            exitPassId: pass.id,
            paymentId: pass.payment.id,
            feeAmountMinor: pass.payment.amountMinor,
            feeCurrency: pass.payment.currency,
            ...(input.note ? { note: input.note } : {}),
          },
        },
        tx,
      );

      const row = await tx.parkingSession.findUniqueOrThrow({
        where: { id: sessionId },
        select: SESSION_SELECT,
      });
      const guards = actor.guardProfileId
        ? new Map([[actor.guardProfileId, actor.userId]])
        : new Map<string, string>();
      return toParkingSession(row, guards);
    });
  }

  /** The exit-pass checks shared by the scan and the approval. */
  private assertPassUsable<
    T extends {
      expiresAt: Date;
      usedAt: Date | null;
      revokedAt: Date | null;
      payment: { status: string };
      session: { siteId: string; status: string };
    },
  >(pass: T | null, siteId: string): asserts pass is T {
    if (!pass) {
      throw new ApiException("SCAN_QR_INVALID");
    }
    if (pass.usedAt || pass.session.status === "COMPLETED") {
      throw new ApiException("SCAN_ALREADY_CHECKED_OUT");
    }
    if (pass.revokedAt) {
      throw new ApiException("SCAN_EXIT_PASS_LOST");
    }
    if (pass.session.siteId !== siteId) {
      throw new ApiException("SCAN_QR_INVALID", "This exit pass is for another parking site.");
    }
    if (pass.expiresAt <= new Date()) {
      throw new ApiException("SCAN_QR_EXPIRED");
    }
    if (pass.session.status !== "ACTIVE" && pass.session.status !== "EXIT_PENDING") {
      throw new ApiException("EXIT_NOT_ACTIVE");
    }
    if (pass.payment.status !== "PAID" && pass.payment.status !== "EXEMPT") {
      throw new ApiException("SCAN_UNPAID_FEE");
    }
  }
}
