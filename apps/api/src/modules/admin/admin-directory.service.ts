import { Injectable } from "@nestjs/common";
import type {
  AdminAuditEntry,
  AdminAuditQuery,
  AdminAuditResponse,
  AdminListOwnersQuery,
  AdminListSitesQuery,
  AdminOwnersResponse,
  AdminSitesResponse,
} from "@chlat/contracts";

import {
  decodeKeysetCursor,
  encodeKeysetCursor,
  type KeysetPosition,
} from "../../common/pagination/keyset-cursor.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { OPEN_SESSION_STATUSES } from "../parking-sessions/session-state-machine.js";
import { resolveRange } from "./admin-range.js";

/** Audit actions that record a refusal by the access control. */
const DENIED = { action: { startsWith: "authz." } } satisfies Prisma.AuditLogWhereInput;

/**
 * Audit actions that record something that went wrong. The `_` is escaped:
 * in SQL `LIKE` a bare `_` matches any one character, so `"_failed"` would
 * also match `payment.failed` (a payment the bank refused — not a failure of
 * the system).
 */
const FAILED = {
  OR: [{ action: { endsWith: "\\_failed" } }, { action: "auth.token_reuse_detected" }],
} satisfies Prisma.AuditLogWhereInput;

/**
 * The admin console's lists: sites, owners and the audit log
 * (docs/admin-api-contract.md §4, §7, §12). Newest first, keyset pages.
 *
 * Nothing secret leaves here: no password hash, no token, no plate. An
 * audit row shows the fact of an action — its metadata stays in the
 * database, except the IP and browser it came from.
 */
@Injectable()
export class AdminDirectoryService {
  constructor(private readonly prisma: PrismaService) {}

  /** `GET /admin/sites`. */
  async sites(query: AdminListSitesQuery): Promise<AdminSitesResponse> {
    const where: Prisma.ParkingSiteWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.ownerId ? { ownerId: query.ownerId } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: "insensitive" } },
              { code: { contains: query.search.toLowerCase() } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.parkingSite.findMany({
      where: withCursor(where, query.cursor),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      select: {
        id: true,
        name: true,
        code: true,
        status: true,
        currency: true,
        timezone: true,
        createdAt: true,
        owner: {
          select: {
            id: true,
            name: true,
            user: { select: { displayName: true, email: true } },
          },
        },
      },
    });
    const { page, next } = paginate(rows, query.limit);

    const open = await this.prisma.parkingSession.groupBy({
      by: ["siteId"],
      where: {
        siteId: { in: page.map((row) => row.id) },
        status: { in: [...OPEN_SESSION_STATUSES] },
      },
      _count: { _all: true },
    });
    const openBySite = new Map(open.map((row) => [row.siteId, row._count._all]));

    return {
      sites: page.map((row) => ({
        id: row.id,
        name: row.name,
        code: row.code,
        status: row.status,
        currency: row.currency,
        timeZone: row.timezone,
        owner: {
          id: row.owner.id,
          displayName: row.owner.user.displayName ?? row.owner.name,
          email: row.owner.user.email,
        },
        activeSessionCount: openBySite.get(row.id) ?? 0,
        createdAt: row.createdAt,
      })),
      page: next,
    };
  }

  /** `GET /admin/owners`. */
  async owners(query: AdminListOwnersQuery): Promise<AdminOwnersResponse> {
    const where: Prisma.ParkingOwnerWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search, mode: "insensitive" } },
              { user: { email: { contains: query.search.toLowerCase() } } },
              { user: { displayName: { contains: query.search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.parkingOwner.findMany({
      where: withCursor(where, query.cursor),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      select: {
        id: true,
        userId: true,
        name: true,
        status: true,
        createdAt: true,
        user: { select: { email: true, displayName: true } },
        _count: { select: { sites: true } },
      },
    });
    const { page, next } = paginate(rows, query.limit);

    return {
      owners: page.map((row) => ({
        id: row.id,
        userId: row.userId,
        email: row.user.email,
        displayName: row.user.displayName ?? row.name,
        siteCount: row._count.sites,
        suspended: row.status === "suspended",
        createdAt: row.createdAt,
      })),
      page: next,
    };
  }

  /** `GET /admin/audit` — the last 7 days by default. */
  async audit(query: AdminAuditQuery): Promise<AdminAuditResponse> {
    const range = resolveRange(query, 7);

    const outcome: Prisma.AuditLogWhereInput =
      query.outcome === "DENIED"
        ? DENIED
        : query.outcome === "FAILURE"
          ? FAILED
          : query.outcome === "SUCCESS"
            ? { NOT: [DENIED, FAILED] }
            : {};

    const where: Prisma.AuditLogWhereInput = {
      createdAt: { gte: range.from, lt: range.to },
      ...(query.action ? { action: query.action } : {}),
      ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
      ...(query.siteId ? { siteId: query.siteId } : {}),
      ...(query.targetType ? { entityType: query.targetType } : {}),
      ...outcome,
    };

    const rows = await this.prisma.auditLog.findMany({
      where: withCursor(where, query.cursor),
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
      select: {
        id: true,
        action: true,
        actorUserId: true,
        siteId: true,
        entityType: true,
        entityId: true,
        reason: true,
        metadataJson: true,
        requestId: true,
        createdAt: true,
      },
    });
    const { page, next } = paginate(rows, query.limit);

    const actorIds = [
      ...new Set(page.flatMap((row) => (row.actorUserId ? [row.actorUserId] : []))),
    ];
    const actors = await this.prisma.user.findMany({
      where: { id: { in: actorIds } },
      select: { id: true, role: true, scopeKind: true },
    });
    const actorById = new Map(actors.map((actor) => [actor.id, actor]));

    return {
      entries: page.map((row): AdminAuditEntry => {
        const actor = row.actorUserId ? actorById.get(row.actorUserId) : undefined;
        const metadata = asRecord(row.metadataJson);
        return {
          id: row.id,
          action: row.action,
          outcome: outcomeOf(row.action),
          actorUserId: row.actorUserId,
          actorRole: actor?.role ?? null,
          siteId: row.siteId,
          targetType: row.entityType,
          targetId: row.entityId,
          scopeKind: actor?.scopeKind ?? null,
          reason: row.reason,
          ipAddress: typeof metadata["ip"] === "string" ? metadata["ip"] : null,
          userAgent: typeof metadata["userAgent"] === "string" ? metadata["userAgent"] : null,
          requestId: row.requestId,
          createdAt: row.createdAt,
        };
      }),
      page: next,
    };
  }
}

/** SUCCESS, FAILURE or DENIED, from the action name. */
export function outcomeOf(action: string): AdminAuditEntry["outcome"] {
  if (action.startsWith("authz.")) return "DENIED";
  if (action.endsWith("_failed") || action === "auth.token_reuse_detected") return "FAILURE";
  return "SUCCESS";
}

/** Rows strictly after the cursor, in `createdAt desc, id desc` order. */
function withCursor<T extends object>(where: T, cursor: string | undefined) {
  if (!cursor) return where;
  const position: KeysetPosition = decodeKeysetCursor(cursor);
  return {
    AND: [
      where,
      {
        OR: [
          { createdAt: { lt: position.createdAt } },
          { createdAt: position.createdAt, id: { lt: position.id } },
        ],
      },
    ],
  };
}

/** One page, and whether another follows (one extra row was fetched to tell). */
function paginate<T extends { createdAt: Date; id: string }>(rows: T[], limit: number) {
  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  const last = page.at(-1);
  return {
    page,
    next: { nextCursor: hasMore && last ? encodeKeysetCursor(last) : null, hasMore },
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
