import { Injectable } from "@nestjs/common";
import type {
  CreateSessionRequest,
  ListSessionsQuery,
  PaginatedResponse,
  ParkingSession,
  SessionStatus,
} from "@chlat/contracts";

import type { ActorContext } from "../../common/auth/actor.js";
import { hashOpaqueToken, newOpaqueToken } from "../../common/crypto/opaque-token.js";
import { ApiException } from "../../common/errors/api-exception.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { AuditService } from "../audit/audit.service.js";
import { PlateService } from "../plates/plate.service.js";
import { SESSION_SELECT, type SessionRow, toParkingSession } from "./session.mapper.js";
import { assertTransition, OPEN_SESSION_STATUSES } from "./session-state-machine.js";

/** What `POST /parking-sessions` returns (`createSessionRoute`). */
export interface CreatedSession {
  session: ParkingSession;
  /** The raw claim token — the entry QR's payload. Returned once, never stored. */
  claimToken: string;
  claimExpiresAt: string;
}

/** The entry QR lives 1–60 minutes; 5 by default (CLAIM-004). */
const CLAIM_TTL_DEFAULT_SECONDS = 300;
const CLAIM_TTL_MIN_SECONDS = 60;
const CLAIM_TTL_MAX_SECONDS = 3600;

/**
 * Parking sessions — the centre of the domain.
 *
 * - **Day 5:** the scoped list.
 * - **Day 6:** create (with the entry QR), read, manual activation, cancel.
 * - **Day 7:** the claim (→ ticket), the exit and the payment.
 *
 * Every status change goes through `assertTransition` (the state machine), and
 * every write that changes a session also writes its audit row **in the same
 * transaction**: either both are saved or neither is (SESSION-002).
 */
@Injectable()
export class ParkingSessionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly plates: PlateService,
    private readonly audit: AuditService,
  ) {}

  // ---------------------------------------------------------------------------
  // Create — the guard's "entry" action
  // ---------------------------------------------------------------------------

  /**
   * `POST /parking-sessions` — a motorcycle arrives; the guard types its plate.
   *
   * One transaction creates three rows: the session (`PENDING_CLAIM`, no
   * `entryAt` yet), its entry claim (the QR), and the audit row. The response
   * carries the raw claim token **once**; the database only ever sees its hash.
   *
   * `SiteScopeGuard` has already checked that the actor may act at
   * `body.siteId`. Everything else — the status, the guard, the price version,
   * the times — is decided here, never by the client (SESSION-003).
   */
  async create(actor: ActorContext, body: CreateSessionRequest): Promise<CreatedSession> {
    const plate = this.plates.identify(body.plateId, body.plateProvince);

    return this.prisma.$transaction(async (tx) => {
      const site = await tx.parkingSite.findUnique({
        where: { id: body.siteId },
        select: { id: true, status: true, settingsJson: true },
      });

      if (!site) {
        throw new ApiException("PARK_SITE_NOT_FOUND");
      }

      // A deactivated site takes no new sessions. Guards and owners never get
      // here (a deactivated site is outside their scope); a super admin can.
      if (site.status !== "active") {
        throw new ApiException("PARK_INVALID_TRANSITION", "The site is deactivated.", {
          reason: "site-deactivated",
        });
      }

      const settings = readSiteSettings(site.settingsJson);

      // PARK-008: one open session per plate per site (the default policy).
      if (settings.maxActiveSessionsPerPlate === 1) {
        await this.assertNoOpenSession(tx, site.id, plate.normalized, plate.province);
      }

      // SESSION-013: the price version in force now is frozen on the session.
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

      const session: SessionRow = await tx.parkingSession.create({
        data: {
          siteId: site.id,
          plateIdOriginal: plate.original,
          plateProvince: plate.province,
          plateIdNormalized: plate.normalized,
          plateDigest: plate.digest,
          status: "PENDING_CLAIM",
          pricingPolicyId: policy.id,
          pricingPolicyVersion: policy.version,
          createdByGuardId: actor.guardProfileId,
        },
        select: SESSION_SELECT,
      });

      // The entry QR (ADR-008): 256 random bits, only the hash stored.
      const claimToken = newOpaqueToken();
      const claimExpiresAt = new Date(Date.now() + settings.entryClaimTtlSeconds * 1000);

      await tx.entryClaim.create({
        data: {
          sessionId: session.id,
          claimTokenHash: hashOpaqueToken(claimToken),
          expiresAt: claimExpiresAt,
          issuedToGuardId: actor.guardProfileId,
        },
      });

      // No plate and no token in the audit row (CLAIM-003): the session id
      // leads to both for anyone allowed to see them.
      await this.audit.write(
        {
          action: "session.created",
          entityType: "parking_session",
          entityId: session.id,
          siteId: site.id,
          actorUserId: actor.userId,
          metadata: {
            pricingPolicyVersion: policy.version,
            claimExpiresAt: claimExpiresAt.toISOString(),
            ...(body.note ? { note: body.note } : {}),
          },
        },
        tx,
      );

      return {
        session: toParkingSession(session, new Map()),
        claimToken,
        claimExpiresAt: claimExpiresAt.toISOString(),
      };
    });
  }

  /**
   * Refuse a second open session for the same plate at the same site.
   *
   * Two guards may type the same plate at the same instant. A plain "look,
   * then insert" lets both pass, because neither sees the other's row yet. So
   * the check first takes a transaction-scoped **advisory lock** on
   * "this site + this plate": the second request waits for the first to
   * commit, then sees its session. Other plates are not blocked.
   */
  private async assertNoOpenSession(
    tx: Prisma.TransactionClient,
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
      select: { id: true, status: true, entryAt: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    });

    if (open) {
      // The guard needs to know *which* session is in the way, to act on it.
      throw new ApiException("PARK_DUPLICATE_ACTIVE_SESSION", undefined, {
        sessionId: open.id,
        status: open.status,
        entryAt: open.entryAt?.toISOString() ?? null,
        createdAt: open.createdAt.toISOString(),
      });
    }
  }

  // ---------------------------------------------------------------------------
  // Read
  // ---------------------------------------------------------------------------

  /**
   * `GET /parking-sessions/{sessionId}`.
   *
   * `SiteScopeGuard` loaded the session to find its site and refused an
   * out-of-scope caller, so a session at another site is never returned.
   */
  async get(sessionId: string): Promise<ParkingSession> {
    const row = await this.prisma.parkingSession.findUnique({
      where: { id: sessionId },
      select: SESSION_SELECT,
    });

    if (!row) {
      throw new ApiException("PARK_SESSION_NOT_FOUND");
    }

    return toParkingSession(row, await this.userIdsOfGuards([row]));
  }

  // ---------------------------------------------------------------------------
  // Manual activation and cancellation (SESSION-009)
  // ---------------------------------------------------------------------------

  /**
   * `POST /parking-sessions/{sessionId}/activate` — the rider cannot scan the
   * QR (no phone, flat battery), so the guard starts the session by hand.
   *
   * `entryAt` is set now, from the server clock: the fee clock starts here
   * (SESSION-006). The QR stays as it is; if the rider claims it later, the
   * claim sees a session that is no longer pending and refuses (Day 7).
   */
  async activate(actor: ActorContext, sessionId: string, reason: string): Promise<ParkingSession> {
    return this.transition(actor, sessionId, "ACTIVE", reason, async (tx, now) => ({
      data: { entryAt: now },
      audit: { action: "session.activated", metadata: { trigger: "manual" } },
    }));
  }

  /**
   * `POST /parking-sessions/{sessionId}/cancel` — a session that was opened by
   * mistake, or whose rider left without parking.
   *
   * The entry QR is revoked **in the same transaction** (SESSION-010,
   * CLAIM-012): a photo of the screen taken a second earlier is now worthless.
   */
  async cancel(actor: ActorContext, sessionId: string, reason: string): Promise<ParkingSession> {
    return this.transition(actor, sessionId, "CANCELLED", reason, async (tx, now) => {
      const revoked = await tx.entryClaim.updateMany({
        where: { sessionId, claimedAt: null, revokedAt: null },
        data: { revokedAt: now, revokedReason: "session_cancelled" },
      });

      return {
        data: {},
        audit: { action: "session.cancelled", metadata: { revokedClaims: revoked.count } },
      };
    });
  }

  /**
   * Move a `PENDING_CLAIM` session to `to`, atomically.
   *
   * The update only matches a row that is **still** `PENDING_CLAIM`, so two
   * guards pressing "cancel" and "activate" at the same time cannot both win:
   * the second update matches nothing, and the caller gets the state machine's
   * 409 for the state the session is actually in.
   */
  private async transition(
    actor: ActorContext,
    sessionId: string,
    to: Extract<SessionStatus, "ACTIVE" | "CANCELLED">,
    reason: string,
    extra: (
      tx: Prisma.TransactionClient,
      now: Date,
    ) => Promise<{
      data: Prisma.ParkingSessionUpdateManyMutationInput;
      audit: { action: string; metadata: Prisma.InputJsonObject };
    }>,
  ): Promise<ParkingSession> {
    const row = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const from: SessionStatus = "PENDING_CLAIM";
      assertTransition(from, to);

      const { data, audit } = await extra(tx, now);

      const updated = await tx.parkingSession.updateMany({
        where: { id: sessionId, status: from },
        data: { ...data, status: to, rowVersion: { increment: 1 } },
      });

      if (updated.count === 0) {
        const current = await tx.parkingSession.findUnique({
          where: { id: sessionId },
          select: { status: true },
        });
        if (!current) {
          throw new ApiException("PARK_SESSION_NOT_FOUND");
        }
        // Not pending any more: let the state machine name the real problem.
        assertTransition(current.status, to);
        throw new ApiException("PARK_INVALID_TRANSITION", undefined, {
          from: current.status,
          to,
        });
      }

      const session: SessionRow = await tx.parkingSession.findUniqueOrThrow({
        where: { id: sessionId },
        select: SESSION_SELECT,
      });

      await this.audit.write(
        {
          action: audit.action,
          entityType: "parking_session",
          entityId: sessionId,
          siteId: session.siteId,
          actorUserId: actor.userId,
          reason,
          metadata: { from, to, ...audit.metadata },
        },
        tx,
      );

      return session;
    });

    return toParkingSession(row, await this.userIdsOfGuards([row]));
  }

  // ---------------------------------------------------------------------------
  // List (Day 5)
  // ---------------------------------------------------------------------------

  /**
   * `GET /parking-sessions?siteId=…` — the sessions of one site, newest first.
   *
   * `SiteScopeGuard` has already checked that the actor may act at `siteId`
   * (and refused the request when `siteId` is missing), so this method only
   * filters and pages.
   *
   * A `plateId` filter is normalized first, so `1ab 2345` finds `1AB-2345`.
   */
  async list(query: ListSessionsQuery): Promise<PaginatedResponse<ParkingSession>> {
    if (!query.siteId) {
      // Unreachable through the HTTP route (the guard requires it); kept so
      // the method is safe to call from anywhere.
      throw new ApiException("AUTHZ_SCOPE_DENIED", undefined, { reason: "no-target-site" });
    }

    const where: Prisma.ParkingSessionWhereInput = {
      siteId: query.siteId,
      ...(query.status ? { status: query.status } : {}),
      ...(query.plateId
        ? { plateIdNormalized: this.plates.identify(query.plateId).normalized }
        : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: query.from } : {}),
              ...(query.to ? { lt: query.to } : {}),
            },
          }
        : {}),
    };

    const cursor = query.cursor ? decodeCursor(query.cursor) : null;
    const rows: SessionRow[] = await this.prisma.parkingSession.findMany({
      where: cursor
        ? {
            AND: [
              where,
              {
                OR: [
                  { createdAt: { lt: cursor.createdAt } },
                  { createdAt: cursor.createdAt, id: { lt: cursor.id } },
                ],
              },
            ],
          }
        : where,
      select: SESSION_SELECT,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      // One extra row tells us whether there is a next page.
      take: query.limit + 1,
    });

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page.at(-1);

    const userIdByGuardId = await this.userIdsOfGuards(page);

    return {
      data: page.map((row) => toParkingSession(row, userIdByGuardId)),
      page: {
        nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
        hasMore,
      },
    };
  }

  /** Guard profile id → user id, for the guards who completed these sessions. */
  private async userIdsOfGuards(rows: SessionRow[]): Promise<Map<string, string>> {
    const guardIds = [
      ...new Set(rows.flatMap((row) => (row.completedByGuardId ? [row.completedByGuardId] : []))),
    ];

    if (guardIds.length === 0) {
      return new Map();
    }

    const guards = await this.prisma.securityGuard.findMany({
      where: { id: { in: guardIds } },
      select: { id: true, userId: true },
    });

    return new Map(guards.map((guard) => [guard.id, guard.userId]));
  }
}

/** The per-site settings session creation needs, with safe defaults. */
function readSiteSettings(json: unknown): {
  maxActiveSessionsPerPlate: number;
  entryClaimTtlSeconds: number;
} {
  const settings =
    typeof json === "object" && json !== null && !Array.isArray(json)
      ? (json as Record<string, unknown>)
      : {};

  const max = settings["maxActiveSessionsPerPlate"];
  const ttl = settings["entryClaimTtlSeconds"];

  return {
    // Anything but an explicit "allow more" keeps the safe default of 1.
    maxActiveSessionsPerPlate: Number.isInteger(max) && (max as number) > 1 ? (max as number) : 1,
    entryClaimTtlSeconds: Number.isInteger(ttl)
      ? Math.min(CLAIM_TTL_MAX_SECONDS, Math.max(CLAIM_TTL_MIN_SECONDS, ttl as number))
      : CLAIM_TTL_DEFAULT_SECONDS,
  };
}

/**
 * The page cursor: the last row's `createdAt` and `id`, base64url-encoded.
 *
 * Keyset paging (rather than `OFFSET`) stays fast on a big table and never
 * skips or repeats a row when new sessions arrive between two pages.
 */
function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`, "utf8").toString("base64url");
}

/** A UUID, any version. A cursor's id is checked before it reaches a query. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function decodeCursor(cursor: string): { createdAt: Date; id: string } {
  const [iso, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  const createdAt = new Date(iso ?? "");

  // A cursor is opaque to the client but not trusted: a tampered one is a
  // 400, never a database error.
  if (!id || !UUID.test(id) || Number.isNaN(createdAt.getTime())) {
    throw new ApiException("VALIDATION_FAILED", undefined, [
      { path: "cursor", code: "invalid_cursor", message: "The page cursor is not valid" },
    ]);
  }

  return { createdAt, id };
}
