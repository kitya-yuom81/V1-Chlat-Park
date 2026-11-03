import { Injectable } from "@nestjs/common";
import type { PaginationQuery, ParkingSession } from "@chlat/contracts";

import type { ActorContext } from "../../common/auth/actor.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { decodeKeysetCursor, encodeKeysetCursor } from "../../common/pagination/keyset-cursor.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import {
  SESSION_SELECT,
  type SessionRow,
  toParkingSession,
} from "../parking-sessions/session.mapper.js";

/**
 * A member's own parking: the history list and one session (ADR-014 §8).
 * Every lookup is by the caller's id from the token, so a member can never
 * read another member's session: someone else's session is simply "not
 * found".
 */
@Injectable()
export class MemberParkingService {
  constructor(private readonly prisma: PrismaService) {}

  /** `GET /members/me/sessions` — newest first, keyset pages. */
  async list(
    actor: ActorContext,
    query: PaginationQuery,
  ): Promise<{ data: ParkingSession[]; page: { nextCursor: string | null; hasMore: boolean } }> {
    const cursor = query.cursor ? decodeKeysetCursor(query.cursor) : null;
    const rows = await this.prisma.parkingSession.findMany({
      where: {
        riderUserId: actor.userId,
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.createdAt } },
                { createdAt: cursor.createdAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      select: SESSION_SELECT,
    });

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page.at(-1);
    const guards = await this.userIdsOfGuards(page);

    return {
      data: page.map((row) => toParkingSession(row, guards)),
      page: { nextCursor: hasMore && last ? encodeKeysetCursor(last) : null, hasMore },
    };
  }

  /** `GET /members/me/sessions/{id}`. */
  async get(actor: ActorContext, sessionId: string): Promise<ParkingSession> {
    const row = await this.prisma.parkingSession.findFirst({
      where: { id: sessionId, riderUserId: actor.userId },
      select: SESSION_SELECT,
    });
    if (!row) {
      throw new ApiException("PARK_SESSION_NOT_FOUND");
    }
    return toParkingSession(row, await this.userIdsOfGuards([row]));
  }

  /**
   * The id of one of the caller's sessions, for the fee, payment and exit
   * pass routes.
   *
   * @throws {ApiException} `PARK_SESSION_NOT_FOUND` when it is not theirs.
   */
  async ownSessionId(actor: ActorContext, sessionId: string): Promise<string> {
    const row = await this.prisma.parkingSession.findFirst({
      where: { id: sessionId, riderUserId: actor.userId },
      select: { id: true },
    });
    if (!row) {
      throw new ApiException("PARK_SESSION_NOT_FOUND");
    }
    return row.id;
  }

  /**
   * The session a payment belongs to, when it is one of the caller's.
   *
   * @throws {ApiException} `PAYMENT_NOT_FOUND` otherwise.
   */
  async sessionIdOfOwnPayment(actor: ActorContext, paymentId: string): Promise<string> {
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, session: { riderUserId: actor.userId } },
      select: { sessionId: true },
    });
    if (!payment) {
      throw new ApiException("PAYMENT_NOT_FOUND");
    }
    return payment.sessionId;
  }

  /** Guard profile id → user id, for `completedByUserId`. */
  private async userIdsOfGuards(rows: SessionRow[]): Promise<Map<string, string>> {
    const ids = [
      ...new Set(rows.flatMap((row) => (row.completedByGuardId ? [row.completedByGuardId] : []))),
    ];
    if (ids.length === 0) return new Map();
    const guards = await this.prisma.securityGuard.findMany({
      where: { id: { in: ids } },
      select: { id: true, userId: true },
    });
    return new Map(guards.map((guard) => [guard.id, guard.userId]));
  }
}
