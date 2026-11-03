import { z } from "zod";
import {
  AmountMinorSchema,
  CurrencyCodeSchema,
  IsoDateTimeSchema,
  MetadataSchema,
  PaginationQuerySchema,
  UuidSchema,
} from "./common.js";

/**
 * Platform-administration and audit schemas.
 *
 * These power the super-admin console: the site/owner/user management views,
 * the platform-wide revenue and analytics views, and the audit log.
 */

/** The action recorded in an audit row. */
export const AuditActionSchema = z.enum([
  "auth.login",
  "auth.logout",
  "auth.refresh",
  "auth.password_changed",
  "session.created",
  "session.activated",
  "session.cancelled",
  "session.completed",
  "entry_claim.issued",
  "entry_claim.reissued",
  "entry_claim.claimed",
  "entry_claim.revoked",
  "ticket.issued",
  "ticket.revoked",
  "ticket.verified",
  "payment.recorded",
  "payment.exempted",
  "payment.voided",
  "review.opened",
  "review.resolved",
  "site.created",
  "site.updated",
  "site.deactivated",
  "owner.created",
  "owner.suspended",
  "user.suspended",
  "user.reinstated",
  "staff.invited",
  "staff.deactivated",
  "pricing.created",
  "pricing.activated",
  "permission.granted",
  "permission.revoked",
  "audit.exported",
]);
export type AuditAction = z.infer<typeof AuditActionSchema>;

/** The outcome of an audited action. */
export const AuditOutcomeSchema = z.enum(["SUCCESS", "FAILURE", "DENIED"]);
export type AuditOutcome = z.infer<typeof AuditOutcomeSchema>;

/** An audit-log row. */
export const AuditLogSchema = z.object({
  id: UuidSchema,
  action: AuditActionSchema,
  outcome: AuditOutcomeSchema,
  actorUserId: UuidSchema.nullable(),
  actorRole: z.string().nullable(),
  siteId: UuidSchema.nullable(),
  /** The primary entity the action acted on, e.g. a session id. */
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  /** The site scope resolved at the moment of the action. */
  scope: MetadataSchema.optional(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
  requestId: z.string().nullable(),
  createdAt: IsoDateTimeSchema,
});
export type AuditLog = z.infer<typeof AuditLogSchema>;

/** The list query for the audit log. */
export const ListAuditLogQuerySchema = PaginationQuerySchema.extend({
  siteId: UuidSchema.optional(),
  actorUserId: UuidSchema.optional(),
  action: AuditActionSchema.optional(),
  outcome: AuditOutcomeSchema.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
export type ListAuditLogQuery = z.infer<typeof ListAuditLogQuerySchema>;

/** A parking owner. */
export const OwnerSchema = z.object({
  id: UuidSchema,
  userId: UuidSchema,
  email: z.string().nullable(),
  displayName: z.string().nullable(),
  siteCount: z.number().int().nonnegative(),
  suspended: z.boolean(),
  createdAt: IsoDateTimeSchema,
});
export type Owner = z.infer<typeof OwnerSchema>;

/** The body of an owner-creation request. */
export const CreateOwnerRequestSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  displayName: z.string().trim().min(1).max(120),
});
export type CreateOwnerRequest = z.infer<typeof CreateOwnerRequestSchema>;

/** Platform-wide revenue aggregates. */
export const PlatformRevenueSchema = z.object({
  currency: CurrencyCodeSchema,
  collectedMinor: AmountMinorSchema,
  exemptMinor: AmountMinorSchema,
  voidedMinor: AmountMinorSchema,
  failedMinor: AmountMinorSchema,
  sessionCount: z.number().int().nonnegative(),
  paidSessionCount: z.number().int().nonnegative(),
  from: IsoDateTimeSchema,
  to: IsoDateTimeSchema,
});
export type PlatformRevenue = z.infer<typeof PlatformRevenueSchema>;

/** Platform-wide adoption and funnel analytics. */
export const PlatformAnalyticsSchema = z.object({
  sessionsCreated: z.number().int().nonnegative(),
  ticketsIssued: z.number().int().nonnegative(),
  claimsCompleted: z.number().int().nonnegative(),
  exitsCompleted: z.number().int().nonnegative(),
  uniquePlates: z.number().int().nonnegative(),
  claimRate: z.number().min(0).max(1),
  exitRate: z.number().min(0).max(1),
  from: IsoDateTimeSchema,
  to: IsoDateTimeSchema,
});
export type PlatformAnalytics = z.infer<typeof PlatformAnalyticsSchema>;

/** The query for a platform report. */
export const PlatformReportQuerySchema = z.object({
  from: z.coerce.date(),
  to: z.coerce.date(),
  siteId: UuidSchema.optional(),
});
export type PlatformReportQuery = z.infer<typeof PlatformReportQuerySchema>;

/** A site report — sessions, payments and totals for one site. */
export const SiteReportSchema = z.object({
  siteId: UuidSchema,
  currency: CurrencyCodeSchema,
  sessionCount: z.number().int().nonnegative(),
  completedSessionCount: z.number().int().nonnegative(),
  collectedMinor: AmountMinorSchema,
  exemptMinor: AmountMinorSchema,
  outstandingMinor: AmountMinorSchema,
  averageDurationMinutes: z.number().nonnegative(),
  from: IsoDateTimeSchema,
  to: IsoDateTimeSchema,
});
export type SiteReport = z.infer<typeof SiteReportSchema>;

// ---------------------------------------------------------------------------
// The admin console's read endpoints (docs/admin-api-contract.md §2–§4, §7, §12)
// ---------------------------------------------------------------------------

/** One id, or the same parameter repeated (`?siteId=a&siteId=b`). */
const OneOrManyUuids = z
  .union([UuidSchema, z.array(UuidSchema).max(100)])
  .transform((value) => (Array.isArray(value) ? value : [value]));

/**
 * The period of a platform report (ADMIN-014): `from` inclusive, `to`
 * exclusive, at most 366 days. Both are optional; the API fills in the last
 * 30 days, and refuses a range that is reversed or too long.
 */
export const AdminRangeQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  siteId: OneOrManyUuids.optional(),
  ownerId: UuidSchema.optional(),
});
export type AdminRangeQuery = z.infer<typeof AdminRangeQuerySchema>;

/** The money figures of one currency. Amounts in minor units; never summed across currencies. */
const RevenueFiguresShape = {
  currency: CurrencyCodeSchema,
  collectedMinor: AmountMinorSchema,
  exemptMinor: AmountMinorSchema,
  voidedMinor: AmountMinorSchema,
  failedCount: z.number().int().nonnegative(),
  uncollectedMinor: AmountMinorSchema,
  uncollectedSessionCount: z.number().int().nonnegative(),
};

/** `GET /admin/revenue` (ADMIN-001 … ADMIN-003). */
export const AdminRevenueSchema = z.object({
  from: IsoDateTimeSchema,
  to: IsoDateTimeSchema,
  /** One row per currency. A platform with KHR and USD sites has two rows. */
  totals: z.array(
    z.object({
      ...RevenueFiguresShape,
      exemptRatio: z.number().min(0).max(1),
      voidedRatio: z.number().min(0).max(1),
      /** Payments not captured: KHQR intents not paid yet, or a paid row with no capture time. */
      uncapturedPaymentCount: z.number().int().nonnegative(),
      uncapturedMinor: AmountMinorSchema,
    }),
  ),
  bySite: z.array(
    z.object({
      siteId: UuidSchema,
      siteName: z.string(),
      ownerId: UuidSchema,
      ownerName: z.string(),
      ...RevenueFiguresShape,
    }),
  ),
  byOwner: z.array(
    z.object({
      ownerId: UuidSchema,
      ownerName: z.string(),
      siteCount: z.number().int().nonnegative(),
      ...RevenueFiguresShape,
    }),
  ),
  /** One row per day (Asia/Phnom_Penh) and currency, with any money in it. */
  timeSeries: z.array(
    z.object({
      period: z.string(),
      currency: CurrencyCodeSchema,
      collectedMinor: AmountMinorSchema,
      exemptMinor: AmountMinorSchema,
      voidedMinor: AmountMinorSchema,
      failedCount: z.number().int().nonnegative(),
    }),
  ),
});
export type AdminRevenue = z.infer<typeof AdminRevenueSchema>;

/** `GET /admin/adoption` — the period and the trend's step. */
export const AdminAdoptionQuerySchema = AdminRangeQuerySchema.extend({
  granularity: z.enum(["day", "week", "month"]).default("day"),
});
export type AdminAdoptionQuery = z.infer<typeof AdminAdoptionQuerySchema>;

/**
 * `GET /admin/adoption` (ADMIN-004 … ADMIN-010), for the V1 rider flow.
 *
 * Every figure is an aggregate. **No plate and no plate digest is ever
 * returned.** "Distinct plates" counts motorcycles, not people.
 */
export const AdminAdoptionSchema = z.object({
  from: IsoDateTimeSchema,
  to: IsoDateTimeSchema,
  /** Members (not suspended), at the end of the period. */
  registeredUserCount: z.number().int().nonnegative(),
  /** Distinct plates of guest sessions in the period. */
  distinctGuestCount: z.number().int().nonnegative(),
  /** Distinct plates of every session in the period (members and guests). */
  activeUserCount: z.number().int().nonnegative(),
  funnel: z.object({
    sessionsCreated: z.number().int().nonnegative(),
    sessionsCheckedIn: z.number().int().nonnegative(),
    sessionsCompleted: z.number().int().nonnegative(),
    /** checked in / created */
    checkInRate: z.number().min(0).max(1),
    /** completed / checked in */
    completionRate: z.number().min(0).max(1),
  }),
  /** Plates with 2 or more sessions / distinct plates. */
  repeatRate: z.number().min(0).max(1),
  repeatPlateCount: z.number().int().nonnegative(),
  /** How sessions were opened: member SmartPass, guest QR, or typed by a guard. */
  byEntryMethod: z.object({
    smartPass: z.number().int().nonnegative(),
    guestQr: z.number().int().nonnegative(),
    guardManual: z.number().int().nonnegative(),
  }),
  /** The member pipeline, at the end of the period. */
  registrations: z.object({
    approved: z.number().int().nonnegative(),
    pending: z.number().int().nonnegative(),
    rejected: z.number().int().nonnegative(),
  }),
  bySite: z.array(
    z.object({
      siteId: UuidSchema,
      siteName: z.string(),
      ownerId: UuidSchema,
      ownerName: z.string(),
      sessionsCreated: z.number().int().nonnegative(),
      sessionsCompleted: z.number().int().nonnegative(),
      distinctPlates: z.number().int().nonnegative(),
      smartPassSessions: z.number().int().nonnegative(),
      guestSessions: z.number().int().nonnegative(),
    }),
  ),
  trend: z.array(
    z.object({
      period: z.string(),
      sessions: z.number().int().nonnegative(),
      sessionsCompleted: z.number().int().nonnegative(),
      distinctPlates: z.number().int().nonnegative(),
    }),
  ),
  /** `broken` once `PLATE_PEPPER` is rotated: older digests no longer match (ADR-010). */
  digestContinuity: z.enum(["intact", "broken"]),
});
export type AdminAdoption = z.infer<typeof AdminAdoptionSchema>;

/** `GET /admin/sites` — filters and keyset paging. */
export const AdminListSitesQuerySchema = PaginationQuerySchema.extend({
  status: z.enum(["active", "deactivated"]).optional(),
  ownerId: UuidSchema.optional(),
  search: z.string().trim().min(1).max(120).optional(),
});
export type AdminListSitesQuery = z.infer<typeof AdminListSitesQuerySchema>;

/** One site in the platform list (§4). */
export const AdminSiteSchema = z.object({
  id: UuidSchema,
  name: z.string(),
  code: z.string(),
  status: z.enum(["active", "deactivated"]),
  currency: CurrencyCodeSchema,
  timeZone: z.string(),
  owner: z.object({
    id: UuidSchema,
    displayName: z.string(),
    email: z.string().nullable(),
  }),
  activeSessionCount: z.number().int().nonnegative(),
  createdAt: IsoDateTimeSchema,
});
export type AdminSite = z.infer<typeof AdminSiteSchema>;

const AdminPageSchema = z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() });

export const AdminSitesResponseSchema = z.object({
  sites: z.array(AdminSiteSchema),
  page: AdminPageSchema,
});
export type AdminSitesResponse = z.infer<typeof AdminSitesResponseSchema>;

/** `GET /admin/owners` (§7). */
export const AdminListOwnersQuerySchema = PaginationQuerySchema.extend({
  status: z.enum(["active", "suspended"]).optional(),
  search: z.string().trim().min(1).max(120).optional(),
});
export type AdminListOwnersQuery = z.infer<typeof AdminListOwnersQuerySchema>;

export const AdminOwnersResponseSchema = z.object({
  owners: z.array(OwnerSchema),
  page: AdminPageSchema,
});
export type AdminOwnersResponse = z.infer<typeof AdminOwnersResponseSchema>;

/** `GET /admin/audit` (§12): default the last 7 days, newest first. */
export const AdminAuditQuerySchema = PaginationQuerySchema.extend({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  action: z.string().trim().min(1).max(80).optional(),
  outcome: AuditOutcomeSchema.optional(),
  actorUserId: UuidSchema.optional(),
  siteId: UuidSchema.optional(),
  targetType: z.string().trim().min(1).max(60).optional(),
});
export type AdminAuditQuery = z.infer<typeof AdminAuditQuerySchema>;

/**
 * One audit row, as the console shows it. The row records the fact of an
 * action — never a token, a credential or a readable plate (AUDIT-008).
 * `action` is free text: new features add actions without a contract change.
 */
export const AdminAuditEntrySchema = z.object({
  id: UuidSchema,
  action: z.string(),
  outcome: AuditOutcomeSchema,
  actorUserId: UuidSchema.nullable(),
  actorRole: z.string().nullable(),
  siteId: UuidSchema.nullable(),
  targetType: z.string().nullable(),
  targetId: z.string().nullable(),
  scopeKind: z.string().nullable(),
  reason: z.string().nullable(),
  ipAddress: z.string().nullable(),
  userAgent: z.string().nullable(),
  requestId: z.string().nullable(),
  createdAt: IsoDateTimeSchema,
});
export type AdminAuditEntry = z.infer<typeof AdminAuditEntrySchema>;

export const AdminAuditResponseSchema = z.object({
  entries: z.array(AdminAuditEntrySchema),
  page: AdminPageSchema,
});
export type AdminAuditResponse = z.infer<typeof AdminAuditResponseSchema>;
