import { Injectable } from "@nestjs/common";
import type {
  AdminAdoption,
  AdminAdoptionQuery,
  AdminRangeQuery,
  AdminRevenue,
} from "@chlat/contracts";

import { Prisma } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { ratio, REPORT_TIME_ZONE, type ReportRange, resolveRange } from "./admin-range.js";

/** A site in a report, with its owner. */
interface SiteInfo {
  id: string;
  name: string;
  currency: string;
  ownerId: string;
  ownerName: string;
}

/** The money figures of one site and currency. */
interface Figures {
  collectedMinor: number;
  exemptMinor: number;
  voidedMinor: number;
  failedCount: number;
  uncollectedMinor: number;
  uncollectedSessionCount: number;
}

const ZERO: Figures = {
  collectedMinor: 0,
  exemptMinor: 0,
  voidedMinor: 0,
  failedCount: 0,
  uncollectedMinor: 0,
  uncollectedSessionCount: 0,
};

/** `bigint` or `number` from SQL → `number`. Counts and minor-unit sums fit easily. */
const num = (value: unknown): number => Number(value ?? 0);

/**
 * The admin console's two reports (docs/admin-api-contract.md §2–§3).
 *
 * **Revenue.** Money is reported per currency and never added across
 * currencies. `PAID` money counts in the period it was **captured**;
 * `EXEMPT`, `VOIDED` and `FAILED` count in the period they were recorded.
 * Exempt and voided money are their own figures, never netted into
 * "collected". "Uncollected" is the fee of completed sessions with no paid
 * or exempt payment.
 *
 * **Adoption.** Counts of sessions and of **distinct plates** (by the plate
 * digest — the digest itself never leaves the database). A plate is a
 * motorcycle, not a person.
 *
 * Every figure can be narrowed to sites (`siteId`, repeatable) or one owner
 * (`ownerId`). Day, week and month buckets are cut in Asia/Phnom_Penh time.
 */
@Injectable()
export class AdminReportsService {
  constructor(private readonly prisma: PrismaService) {}

  /** `GET /admin/revenue` — the last 30 days by default. */
  async revenue(query: AdminRangeQuery): Promise<AdminRevenue> {
    const range = resolveRange(query, 30);
    const sites = await this.sitesInScope(query);
    const ids = sites.map((site) => site.id);
    const scope = { siteId: { in: ids } };
    const created = { gte: range.from, lt: range.to };

    const [paid, recorded, uncaptured, uncollected, series] = await Promise.all([
      this.prisma.payment.groupBy({
        by: ["siteId", "currency"],
        where: { ...scope, status: "PAID", capturedAt: created },
        _sum: { amountMinor: true },
      }),
      this.prisma.payment.groupBy({
        by: ["siteId", "currency", "status"],
        where: { ...scope, status: { in: ["EXEMPT", "VOIDED", "FAILED"] }, createdAt: created },
        _sum: { amountMinor: true },
        _count: { _all: true },
      }),
      this.prisma.payment.groupBy({
        by: ["currency"],
        where: {
          ...scope,
          capturedAt: null,
          status: { in: ["UNPAID", "PENDING", "PAID"] },
          createdAt: created,
        },
        _sum: { amountMinor: true },
        _count: { _all: true },
      }),
      this.prisma.parkingSession.groupBy({
        by: ["siteId", "feeCurrency"],
        where: {
          ...scope,
          status: "COMPLETED",
          exitAt: created,
          payments: { none: { status: { in: ["PAID", "EXEMPT"] } } },
        },
        _sum: { feeAmountMinor: true },
        _count: { _all: true },
      }),
      this.revenueSeries(ids, range),
    ]);

    // site + currency → figures
    const cells = new Map<string, Figures & { siteId: string; currency: string }>();
    const cell = (siteId: string, currency: string) => {
      const key = `${siteId}|${currency}`;
      let found = cells.get(key);
      if (!found) {
        found = { ...ZERO, siteId, currency };
        cells.set(key, found);
      }
      return found;
    };

    for (const row of paid)
      cell(row.siteId, row.currency).collectedMinor += num(row._sum.amountMinor);
    for (const row of recorded) {
      const target = cell(row.siteId, row.currency);
      if (row.status === "EXEMPT") target.exemptMinor += num(row._sum.amountMinor);
      if (row.status === "VOIDED") target.voidedMinor += num(row._sum.amountMinor);
      if (row.status === "FAILED") target.failedCount += row._count._all;
    }
    for (const row of uncollected) {
      const site = sites.find((candidate) => candidate.id === row.siteId);
      const target = cell(row.siteId, row.feeCurrency ?? site?.currency ?? "KHR");
      target.uncollectedMinor += num(row._sum.feeAmountMinor);
      target.uncollectedSessionCount += row._count._all;
    }

    const siteById = new Map(sites.map((site) => [site.id, site]));
    const bySite = [...cells.values()]
      .filter((row) => siteById.has(row.siteId))
      .map((row) => {
        const site = siteById.get(row.siteId) as SiteInfo;
        return {
          siteId: site.id,
          siteName: site.name,
          ownerId: site.ownerId,
          ownerName: site.ownerName,
          ...pickFigures(row),
          currency: row.currency,
        };
      })
      .sort((a, b) => b.collectedMinor - a.collectedMinor || a.siteName.localeCompare(b.siteName));

    const byOwnerMap = new Map<string, (typeof bySite)[number] & { sites: Set<string> }>();
    for (const row of bySite) {
      const key = `${row.ownerId}|${row.currency}`;
      const found = byOwnerMap.get(key) ?? { ...row, ...ZERO, sites: new Set<string>() };
      addFigures(found, row);
      found.sites.add(row.siteId);
      byOwnerMap.set(key, found);
    }
    const byOwner = [...byOwnerMap.values()].map((row) => ({
      ownerId: row.ownerId,
      ownerName: row.ownerName,
      siteCount: row.sites.size,
      currency: row.currency,
      ...pickFigures(row),
    }));

    const totalsMap = new Map<string, Figures>();
    for (const row of bySite) {
      const found = totalsMap.get(row.currency) ?? { ...ZERO };
      addFigures(found, row);
      totalsMap.set(row.currency, found);
    }
    for (const row of uncaptured) {
      if (!totalsMap.has(row.currency)) totalsMap.set(row.currency, { ...ZERO });
    }
    const totals = [...totalsMap.entries()].map(([currency, figures]) => {
      const gross = figures.collectedMinor + figures.exemptMinor + figures.voidedMinor;
      const pending = uncaptured.find((row) => row.currency === currency);
      return {
        currency,
        ...figures,
        exemptRatio: ratio(figures.exemptMinor, gross),
        voidedRatio: ratio(figures.voidedMinor, gross),
        uncapturedPaymentCount: pending?._count._all ?? 0,
        uncapturedMinor: num(pending?._sum.amountMinor),
      };
    });

    return { from: range.from, to: range.to, totals, bySite, byOwner, timeSeries: series };
  }

  /** `GET /admin/adoption` — the last 30 days by default. */
  async adoption(query: AdminAdoptionQuery): Promise<AdminAdoption> {
    const range = resolveRange(query, 30);
    const sites = await this.sitesInScope(query);
    const ids = sites.map((site) => site.id);
    const window = Prisma.sql`"siteId" = ANY(${ids}::uuid[]) AND "createdAt" >= ${range.from} AND "createdAt" < ${range.to}`;

    const [plates, perSite, completed, trend, members, registrations] = await Promise.all([
      this.prisma.$queryRaw<
        Array<{ distinct_all: bigint; distinct_guest: bigint; repeat_plates: bigint }>
      >`
        SELECT
          COUNT(DISTINCT "plateDigest") AS distinct_all,
          COUNT(DISTINCT "plateDigest") FILTER (WHERE "entryMethod" = 'GUEST_QR') AS distinct_guest,
          (SELECT COUNT(*) FROM (
             SELECT "plateDigest" FROM parking_sessions
             WHERE ${window} AND "plateDigest" IS NOT NULL
             GROUP BY "plateDigest" HAVING COUNT(*) >= 2
           ) AS repeated) AS repeat_plates
        FROM parking_sessions
        WHERE ${window}`,
      this.prisma.$queryRaw<
        Array<{
          siteId: string;
          created: bigint;
          checked_in: bigint;
          plates: bigint;
          smartpass: bigint;
          guest: bigint;
          manual: bigint;
        }>
      >`
        SELECT "siteId",
          COUNT(*) AS created,
          COUNT(*) FILTER (WHERE "entryAt" IS NOT NULL) AS checked_in,
          COUNT(DISTINCT "plateDigest") AS plates,
          COUNT(*) FILTER (WHERE "entryMethod" = 'SMARTPASS') AS smartpass,
          COUNT(*) FILTER (WHERE "entryMethod" = 'GUEST_QR') AS guest,
          COUNT(*) FILTER (WHERE "entryMethod" = 'GUARD_MANUAL') AS manual
        FROM parking_sessions
        WHERE ${window}
        GROUP BY "siteId"`,
      this.prisma.parkingSession.groupBy({
        by: ["siteId"],
        where: {
          siteId: { in: ids },
          status: "COMPLETED",
          exitAt: { gte: range.from, lt: range.to },
        },
        _count: { _all: true },
      }),
      this.adoptionTrend(ids, range, query.granularity),
      this.prisma.user.count({
        where: {
          role: "user",
          status: { not: "suspended" },
          riderProfile: { isNot: null },
          createdAt: { lt: range.to },
        },
      }),
      this.prisma.motorcycleRider.groupBy({
        by: ["status"],
        where: { createdAt: { lt: range.to } },
        _count: { _all: true },
      }),
    ]);

    const totals = plates[0];
    const completedBySite = new Map(completed.map((row) => [row.siteId, row._count._all]));
    const siteById = new Map(sites.map((site) => [site.id, site]));

    let created = 0;
    let checkedIn = 0;
    const byEntryMethod = { smartPass: 0, guestQr: 0, guardManual: 0 };
    const bySite = perSite
      .filter((row) => siteById.has(row.siteId))
      .map((row) => {
        const site = siteById.get(row.siteId) as SiteInfo;
        created += num(row.created);
        checkedIn += num(row.checked_in);
        byEntryMethod.smartPass += num(row.smartpass);
        byEntryMethod.guestQr += num(row.guest);
        byEntryMethod.guardManual += num(row.manual);
        return {
          siteId: site.id,
          siteName: site.name,
          ownerId: site.ownerId,
          ownerName: site.ownerName,
          sessionsCreated: num(row.created),
          sessionsCompleted: completedBySite.get(row.siteId) ?? 0,
          distinctPlates: num(row.plates),
          smartPassSessions: num(row.smartpass),
          guestSessions: num(row.guest),
        };
      })
      .sort((a, b) => b.sessionsCreated - a.sessionsCreated);
    const sessionsCompleted = completed.reduce((sum, row) => sum + row._count._all, 0);

    const distinctAll = num(totals?.distinct_all);
    const repeatPlates = num(totals?.repeat_plates);
    const countOf = (status: string) =>
      registrations.find((row) => row.status === status)?._count._all ?? 0;

    return {
      from: range.from,
      to: range.to,
      registeredUserCount: members,
      distinctGuestCount: num(totals?.distinct_guest),
      activeUserCount: distinctAll,
      funnel: {
        sessionsCreated: created,
        sessionsCheckedIn: checkedIn,
        sessionsCompleted,
        checkInRate: ratio(checkedIn, created),
        completionRate: ratio(sessionsCompleted, checkedIn),
      },
      repeatRate: ratio(repeatPlates, distinctAll),
      repeatPlateCount: repeatPlates,
      byEntryMethod,
      registrations: {
        approved: countOf("APPROVED"),
        pending: countOf("PENDING"),
        rejected: countOf("REJECTED"),
      },
      bySite,
      trend,
      // The pepper is not versioned yet: every digest was made with the same one.
      digestContinuity: "intact",
    };
  }

  // -------------------------------------------------------------------------

  /** The sites a report covers: all, or narrowed by `siteId` and `ownerId`. */
  private async sitesInScope(query: {
    siteId?: string[] | undefined;
    ownerId?: string | undefined;
  }) {
    const rows = await this.prisma.parkingSite.findMany({
      where: {
        ...(query.siteId ? { id: { in: query.siteId } } : {}),
        ...(query.ownerId ? { ownerId: query.ownerId } : {}),
      },
      select: {
        id: true,
        name: true,
        currency: true,
        owner: { select: { id: true, name: true, user: { select: { displayName: true } } } },
      },
      orderBy: { name: "asc" },
    });
    return rows.map((row): SiteInfo => ({
      id: row.id,
      name: row.name,
      currency: row.currency,
      ownerId: row.owner.id,
      ownerName: row.owner.user.displayName ?? row.owner.name,
    }));
  }

  /** Money per day and currency, in Asia/Phnom_Penh days. */
  private async revenueSeries(ids: string[], range: ReportRange) {
    const rows = await this.prisma.$queryRaw<
      Array<{
        period: string;
        currency: string;
        collected: bigint;
        exempt: bigint;
        voided: bigint;
        failed: bigint;
      }>
    >`
      SELECT
        to_char(date_trunc('day', (CASE WHEN status = 'PAID' THEN "capturedAt" ELSE "createdAt" END)
          AT TIME ZONE ${REPORT_TIME_ZONE}), 'YYYY-MM-DD') AS period,
        currency,
        COALESCE(SUM("amountMinor") FILTER (WHERE status = 'PAID'), 0) AS collected,
        COALESCE(SUM("amountMinor") FILTER (WHERE status = 'EXEMPT'), 0) AS exempt,
        COALESCE(SUM("amountMinor") FILTER (WHERE status = 'VOIDED'), 0) AS voided,
        COUNT(*) FILTER (WHERE status = 'FAILED') AS failed
      FROM payments
      WHERE "siteId" = ANY(${ids}::uuid[])
        AND (
          (status = 'PAID' AND "capturedAt" >= ${range.from} AND "capturedAt" < ${range.to})
          OR (status IN ('EXEMPT', 'VOIDED', 'FAILED')
              AND "createdAt" >= ${range.from} AND "createdAt" < ${range.to})
        )
      GROUP BY 1, 2
      ORDER BY 1, 2`;

    return rows.map((row) => ({
      period: row.period,
      currency: row.currency,
      collectedMinor: num(row.collected),
      exemptMinor: num(row.exempt),
      voidedMinor: num(row.voided),
      failedCount: num(row.failed),
    }));
  }

  /** Sessions per day, week (from Monday) or month, in Asia/Phnom_Penh time. */
  private async adoptionTrend(
    ids: string[],
    range: ReportRange,
    granularity: "day" | "week" | "month",
  ) {
    const format = granularity === "month" ? "YYYY-MM" : "YYYY-MM-DD";
    const rows = await this.prisma.$queryRaw<
      Array<{ period: string; sessions: bigint; completed: bigint; plates: bigint }>
    >`
      SELECT
        to_char(date_trunc(${granularity}, "createdAt" AT TIME ZONE ${REPORT_TIME_ZONE}), ${format}) AS period,
        COUNT(*) AS sessions,
        COUNT(*) FILTER (WHERE status = 'COMPLETED') AS completed,
        COUNT(DISTINCT "plateDigest") AS plates
      FROM parking_sessions
      WHERE "siteId" = ANY(${ids}::uuid[])
        AND "createdAt" >= ${range.from} AND "createdAt" < ${range.to}
      GROUP BY 1
      ORDER BY 1`;

    return rows.map((row) => ({
      period: row.period,
      sessions: num(row.sessions),
      sessionsCompleted: num(row.completed),
      distinctPlates: num(row.plates),
    }));
  }
}

/** The six money figures of a row. */
function pickFigures(row: Figures): Figures {
  return {
    collectedMinor: row.collectedMinor,
    exemptMinor: row.exemptMinor,
    voidedMinor: row.voidedMinor,
    failedCount: row.failedCount,
    uncollectedMinor: row.uncollectedMinor,
    uncollectedSessionCount: row.uncollectedSessionCount,
  };
}

/** `target += source`, figure by figure. */
function addFigures(target: Figures, source: Figures): void {
  target.collectedMinor += source.collectedMinor;
  target.exemptMinor += source.exemptMinor;
  target.voidedMinor += source.voidedMinor;
  target.failedCount += source.failedCount;
  target.uncollectedMinor += source.uncollectedMinor;
  target.uncollectedSessionCount += source.uncollectedSessionCount;
}
