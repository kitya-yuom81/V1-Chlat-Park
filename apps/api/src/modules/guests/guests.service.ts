import { Injectable } from "@nestjs/common";
import type {
  CreateGuestEntryRequest,
  CreateGuestEntryResponse,
  GuestSession,
  IssuedQr,
  RecoverGuestRequest,
  RecoverGuestResponse,
} from "@chlat/contracts";

import { hashOpaqueToken, newOpaqueToken } from "../../common/crypto/opaque-token.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { Prisma } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { AuditService } from "../audit/audit.service.js";
import { OPEN_SESSION_STATUSES } from "../parking-sessions/session-state-machine.js";
import { PlateService } from "../plates/plate.service.js";
import { calculateFee, readPricingConfig } from "../pricing/fee-calculator.js";
import { newRecoveryCode } from "./recovery-code.js";

/** How long a guest's entry QR works: long enough to walk from the poster to the gate. */
export const GUEST_ENTRY_QR_TTL_MS = 15 * 60 * 1000;

/** How many times a clashing recovery code is drawn again (1 in 10¹² per try). */
const RECOVERY_CODE_TRIES = 5;

type Tx = Prisma.TransactionClient;

/** The columns the guest's view of their parking needs. */
const GUEST_SESSION_SELECT = {
  id: true,
  status: true,
  entryAt: true,
  plateIdOriginal: true,
  plateProvince: true,
  feeAmountMinor: true,
  feeCurrency: true,
  site: { select: { name: true } },
  pricingPolicy: { select: { configurationJson: true } },
  ticket: { select: { publicReference: true } },
  payments: {
    orderBy: { createdAt: "desc" },
    take: 1,
    select: { status: true },
  },
} as const satisfies Prisma.ParkingSessionSelect;

type GuestSessionRow = Prisma.ParkingSessionGetPayload<{ select: typeof GUEST_SESSION_SELECT }>;

/**
 * Guests (ADR-014 §4): parking without an account.
 *
 * 1. The guest scans the poster QR at the entrance (it names the site) and
 *    types the plate (`createEntry`). The session waits for the guard
 *    (`PENDING_CLAIM`, read as "waiting for check-in"); the fee clock has not
 *    started.
 * 2. The response carries three things, each once:
 *    - the **entry QR** — single use, 15 minutes — that the guard scans;
 *    - the **guest credential** — a secret the browser keeps, presented in
 *      the request body for everything that follows;
 *    - the **recovery code** (`XXXX-XXXX`) — for a guest who loses the
 *      browser: with the site and the plate it issues a new credential.
 * 3. The guard scans the entry QR, compares the plate and confirms
 *    (`GateService`). The session becomes `ACTIVE`.
 *
 * Storage follows ADR-008: the entry QR is an `entry_claims` row and the
 * credential is the session's `tickets` row — only SHA-256 hashes are kept.
 * The recovery code is the ticket's `publicReference`.
 *
 * Every refusal for a bad or old credential is the same
 * `GUEST_CREDENTIAL_INVALID`, so a caller cannot tell "never existed" from
 * "replaced".
 */
@Injectable()
export class GuestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plates: PlateService,
    private readonly audit: AuditService,
  ) {}

  /**
   * `POST /guest/entries`.
   *
   * @throws {ApiException} `PARK_SITE_NOT_FOUND` (unknown or deactivated
   *         site), `PARK_PLATE_INVALID`, `PARK_DUPLICATE_ACTIVE_SESSION` (the
   *         plate is already parked here).
   */
  async createEntry(input: CreateGuestEntryRequest): Promise<CreateGuestEntryResponse> {
    const plate = this.plates.identify(input.plateId, input.plateProvince);
    const entryQr = newEntryQr();
    const credential = newOpaqueToken();

    const sessionId = await this.prisma.$transaction(async (tx) => {
      const site = await tx.parkingSite.findUnique({
        where: { code: input.siteCode },
        select: { id: true, status: true },
      });
      // A deactivated site looks like an unknown one to the public.
      if (!site || site.status !== "active") {
        throw new ApiException("PARK_SITE_NOT_FOUND");
      }

      await this.clearOpenSession(tx, site.id, plate.normalized, plate.province);

      const policy = await tx.pricingPolicy.findFirst({
        where: { siteId: site.id, isActive: true, effectiveFrom: { lte: new Date() } },
        orderBy: [{ effectiveFrom: "desc" }, { version: "desc" }],
        select: { id: true, version: true },
      });
      if (!policy) {
        throw new ApiException(
          "PARK_INVALID_TRANSITION",
          "This site has no price set yet, so it cannot take guests.",
          { reason: "no-pricing-policy" },
        );
      }

      const session = await tx.parkingSession.create({
        data: {
          siteId: site.id,
          plateIdOriginal: plate.original,
          plateProvince: plate.province,
          plateIdNormalized: plate.normalized,
          plateDigest: plate.digest,
          entryMethod: "GUEST_QR",
          status: "PENDING_CLAIM",
          pricingPolicyId: policy.id,
          pricingPolicyVersion: policy.version,
        },
        select: { id: true },
      });

      await tx.entryClaim.create({
        data: {
          sessionId: session.id,
          claimTokenHash: entryQr.hash,
          expiresAt: entryQr.issued.expiresAt,
        },
      });

      await this.createTicket(tx, session.id, plate.digest, hashOpaqueToken(credential));

      // No plate, no token, no recovery code in the audit row.
      await this.audit.write(
        {
          action: "session.created",
          entityType: "parking_session",
          entityId: session.id,
          siteId: site.id,
          actorUserId: null,
          metadata: { entryMethod: "GUEST_QR", pricingPolicyVersion: policy.version },
        },
        tx,
      );

      return session.id;
    });

    return {
      session: await this.view(sessionId),
      entryQr: entryQr.issued,
      guestCredential: credential,
    };
  }

  /** `POST /guest/session` — the guest's view of their parking. */
  async session(credential: string): Promise<GuestSession> {
    const sessionId = await this.sessionIdFor(credential);
    return this.view(sessionId);
  }

  /**
   * `POST /guest/entries/qr` — a new guest QR; the previous one stops working.
   *
   * - Before check-in: a new entry QR, for a guest whose QR ran out.
   * - After check-in: a new QR for the exit, for a guest who lost theirs (the
   *   guest's QR lasts until check-out, so this is rare).
   */
  async renewEntryQr(credential: string): Promise<{ entryQr: IssuedQr }> {
    const sessionId = await this.sessionIdFor(credential);

    return this.prisma.$transaction(async (tx) => {
      const session = await tx.parkingSession.findUniqueOrThrow({
        where: { id: sessionId },
        select: { status: true, siteId: true },
      });
      if (!OPEN_SESSION_STATUSES.includes(session.status)) {
        throw new ApiException("PARK_INVALID_TRANSITION", "This parking session has ended.", {
          from: session.status,
        });
      }

      const entryQr = await this.replaceGuestQr(tx, sessionId, session.status);

      await this.audit.write(
        {
          action: "guest.entry_qr_renewed",
          entityType: "parking_session",
          entityId: sessionId,
          siteId: session.siteId,
          actorUserId: null,
          metadata: { checkedIn: session.status !== "PENDING_CLAIM" },
        },
        tx,
      );
      return { entryQr };
    });
  }

  /**
   * Replaces a guest's QR: every QR still in force for the session stops
   * working, and a new one is issued.
   *
   * Before check-in the new QR is an entry QR with the usual short life.
   * After check-in it is born already checked in: it opens nothing at the
   * entry and is valid at the exit until check-out (ADR-014, one QR).
   */
  private async replaceGuestQr(tx: Tx, sessionId: string, status: string): Promise<IssuedQr> {
    const now = new Date();
    const checkedIn = status !== "PENDING_CLAIM";
    const entryQr = newEntryQr(now.getTime());

    await tx.entryClaim.updateMany({
      where: { sessionId, revokedAt: null, ...(checkedIn ? {} : { claimedAt: null }) },
      data: { revokedAt: now, revokedReason: "reissued" },
    });
    await tx.entryClaim.create({
      data: {
        sessionId,
        claimTokenHash: entryQr.hash,
        expiresAt: checkedIn ? now : entryQr.issued.expiresAt,
        ...(checkedIn ? { claimedAt: now } : {}),
      },
    });
    return checkedIn ? { token: entryQr.issued.token, expiresAt: now } : entryQr.issued;
  }

  /**
   * `POST /guest/recover` — the site, the plate and the recovery code issue a
   * new credential for the guest's **open** session. The old credential stops
   * working (only one hash is kept).
   *
   * Every mismatch — unknown code, wrong plate, wrong site, session already
   * ended — is the same `GUEST_CREDENTIAL_INVALID`.
   */
  async recover(input: RecoverGuestRequest): Promise<RecoverGuestResponse> {
    const plate = this.plates.identify(input.plateId, input.plateProvince);
    const credential = newOpaqueToken();

    const ticket = await this.prisma.ticket.findUnique({
      where: { publicReference: input.recoveryCode },
      select: {
        id: true,
        status: true,
        session: {
          select: {
            id: true,
            status: true,
            siteId: true,
            entryMethod: true,
            plateProvince: true,
            plateIdNormalized: true,
            site: { select: { code: true } },
          },
        },
      },
    });

    const session = ticket?.session;
    const matches =
      ticket !== null &&
      ticket.status === "ISSUED" &&
      session !== undefined &&
      session.entryMethod === "GUEST_QR" &&
      session.site.code === input.siteCode &&
      session.plateProvince === plate.province &&
      session.plateIdNormalized === plate.normalized &&
      OPEN_SESSION_STATUSES.includes(session.status);

    if (!matches || !ticket || !session) {
      throw new ApiException("GUEST_CREDENTIAL_INVALID");
    }

    const entryQr = await this.prisma.$transaction(async (tx) => {
      await tx.ticket.update({
        where: { id: ticket.id },
        data: { tokenHash: hashOpaqueToken(credential) },
      });
      // The QR moves to the new phone too: the old phone's QR stops working.
      const issued = await this.replaceGuestQr(tx, session.id, session.status);
      await this.audit.write(
        {
          action: "guest.recovered",
          entityType: "parking_session",
          entityId: session.id,
          siteId: session.siteId,
          actorUserId: null,
          metadata: {},
        },
        tx,
      );
      return issued;
    });

    return { session: await this.view(session.id), guestCredential: credential, entryQr };
  }

  // -------------------------------------------------------------------------

  /**
   * The session a credential belongs to.
   *
   * @throws {ApiException} `GUEST_CREDENTIAL_INVALID` for any credential that
   *         is not the current one of a guest session.
   */
  async sessionIdFor(credential: string): Promise<string> {
    const ticket = await this.prisma.ticket.findUnique({
      where: { tokenHash: hashOpaqueToken(credential) },
      select: { status: true, sessionId: true, session: { select: { entryMethod: true } } },
    });
    if (!ticket || ticket.status !== "ISSUED" || ticket.session.entryMethod !== "GUEST_QR") {
      throw new ApiException("GUEST_CREDENTIAL_INVALID");
    }
    return ticket.sessionId;
  }

  /** The guest's view: status, entry time, the fee so far, the payment status. */
  async view(sessionId: string, now = new Date()): Promise<GuestSession> {
    const row = await this.prisma.parkingSession.findUniqueOrThrow({
      where: { id: sessionId },
      select: GUEST_SESSION_SELECT,
    });
    return toGuestSession(row, now);
  }

  /**
   * Before a new guest entry: one open session per plate per site (PARK-008).
   *
   * A guest who gave up before check-in leaves a `PENDING_CLAIM` session
   * whose entry QR expired. That one is cancelled here, so the plate can park
   * again. Anything else that is open — a session waiting with a live QR, or
   * a motorcycle already inside — refuses the new entry.
   *
   * The advisory lock is the one every entry path takes for this site +
   * plate, so a guest entry and a guard's typed entry cannot both win.
   */
  private async clearOpenSession(
    tx: Tx,
    siteId: string,
    plateNormalized: string,
    plateProvince: string,
  ): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${siteId}:${plateProvince}:${plateNormalized}`}, 0))`;

    const open = await tx.parkingSession.findFirst({
      where: {
        siteId,
        plateProvince,
        plateIdNormalized: plateNormalized,
        status: { in: [...OPEN_SESSION_STATUSES] },
      },
      select: {
        id: true,
        status: true,
        entryMethod: true,
        entryClaims: {
          where: { claimedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
          select: { id: true },
        },
      },
    });
    if (!open) return;

    const abandoned =
      open.status === "PENDING_CLAIM" &&
      open.entryMethod === "GUEST_QR" &&
      open.entryClaims.length === 0;
    if (!abandoned) {
      // No session id in the answer: this is a public route.
      throw new ApiException(
        "PARK_DUPLICATE_ACTIVE_SESSION",
        "This motorcycle is already parked here.",
      );
    }

    const now = new Date();
    await tx.parkingSession.update({
      where: { id: open.id },
      data: { status: "CANCELLED", rowVersion: { increment: 1 } },
    });
    await tx.entryClaim.updateMany({
      where: { sessionId: open.id, claimedAt: null, revokedAt: null },
      data: { revokedAt: now, revokedReason: "session_cancelled" },
    });
    await tx.ticket.updateMany({
      where: { sessionId: open.id, status: "ISSUED" },
      data: { status: "REVOKED", revokedAt: now, revokedReason: "session_cancelled" },
    });
    await this.audit.write(
      {
        action: "session.cancelled",
        entityType: "parking_session",
        entityId: open.id,
        siteId,
        actorUserId: null,
        reason: "The guest never checked in and parked again.",
        metadata: { trigger: "guest_reentry" },
      },
      tx,
    );
  }

  /** The guest's ticket: the credential hash and a fresh, unique recovery code. */
  private async createTicket(tx: Tx, sessionId: string, plateDigest: string, tokenHash: string) {
    for (let attempt = 1; attempt <= RECOVERY_CODE_TRIES; attempt += 1) {
      const publicReference = newRecoveryCode();
      const clash = await tx.ticket.findUnique({
        where: { publicReference },
        select: { id: true },
      });
      if (clash) continue;
      return tx.ticket.create({
        data: { sessionId, publicReference, tokenHash, plateDigest, status: "ISSUED" },
        select: { id: true },
      });
    }
    throw new Error("Could not draw a unique recovery code.");
  }
}

/** A new entry QR: the token for the guest, the hash for the database. */
function newEntryQr(now = Date.now()): { issued: IssuedQr; hash: string } {
  const token = newOpaqueToken();
  return {
    issued: { token, expiresAt: new Date(now + GUEST_ENTRY_QR_TTL_MS) },
    hash: hashOpaqueToken(token),
  };
}

/** A session row → the guest's view. */
function toGuestSession(row: GuestSessionRow, now: Date): GuestSession {
  let feeSoFar: GuestSession["feeSoFar"] = null;

  if (row.feeAmountMinor !== null && row.feeCurrency !== null) {
    // The fee frozen at exit (Day 12).
    feeSoFar = { amountMinor: row.feeAmountMinor, currency: row.feeCurrency };
  } else if (
    row.entryAt &&
    row.pricingPolicy &&
    (row.status === "ACTIVE" || row.status === "EXIT_PENDING")
  ) {
    const fee = calculateFee(
      readPricingConfig(row.pricingPolicy.configurationJson),
      row.entryAt,
      now,
    );
    feeSoFar = { amountMinor: fee.amountMinor, currency: fee.currency };
  }

  return {
    sessionId: row.id,
    siteName: row.site.name,
    plateIdOriginal: row.plateIdOriginal,
    plateProvince: row.plateProvince,
    status: row.status,
    entryAt: row.entryAt,
    feeSoFar,
    paymentStatus: row.payments[0]?.status ?? null,
    recoveryCode: row.ticket?.publicReference ?? "",
  };
}
