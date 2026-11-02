/**
 * The admin console's view of the API contract.
 *
 * These types mirror `docs/admin-api-contract.md` §2–§13. They are declared
 * here rather than imported because the admin routes are not yet in
 * `packages/contracts` (that package is owned by the API workstream); as soon
 * as they land, the generated `@chlat/api-client` types replace these and the
 * calls in `queries.ts` become typed at the path level.
 *
 * Nothing here re-implements a domain rule. Each field is exactly what the
 * API returns; the console only formats and lays it out.
 */

/** A page cursor, as returned by every list endpoint. */
export interface PageInfo {
  nextCursor: string | null;
  hasMore: boolean;
}

/** The currency-grouped revenue total for one site. */
export interface RevenueSiteRow {
  siteId: string;
  siteName: string;
  ownerId: string;
  ownerName: string;
  currency: string;
  collectedMinor: number;
  exemptMinor: number;
  voidedMinor: number;
  failedCount: number;
  uncollectedMinor: number;
  uncollectedSessionCount: number;
}

/** The currency-grouped revenue total for one owner. */
export interface RevenueOwnerRow {
  ownerId: string;
  ownerName: string;
  currency: string;
  siteCount: number;
  collectedMinor: number;
  exemptMinor: number;
  voidedMinor: number;
  failedCount: number;
  uncollectedMinor: number;
  uncollectedSessionCount: number;
}

/** One bucket of the revenue time series. */
export interface RevenuePeriodRow {
  period: string;
  collectedMinor: number;
  exemptMinor: number;
  voidedMinor: number;
  failedCount: number;
  uncollectedMinor: number;
}

/** `GET /admin/revenue` — docs §2.2. */
export interface RevenueResponse {
  from: string;
  to: string;
  currency: string;
  collectedMinor: number;
  exemptMinor: number;
  voidedMinor: number;
  failedCount: number;
  uncollectedMinor: number;
  uncollectedSessionCount: number;
  exemptRatio: number;
  voidedRatio: number;
  uncapturedPaymentCount: number;
  uncapturedMinor: number;
  bySite: RevenueSiteRow[];
  byOwner: RevenueOwnerRow[];
  timeSeries: RevenuePeriodRow[];
}

/** The usage funnel — docs §3.2. */
export interface AdoptionFunnel {
  sessionsCreated: number;
  claimsIssued: number;
  ticketsIssued: number;
  sessionsCompleted: number;
  claimRate: number;
  completionRate: number;
}

/** The registered-versus-guest session split. */
export interface RegisteredVsGuest {
  registeredSessions: number;
  guestSessions: number;
}

/** Per-site adoption figures. */
export interface AdoptionSiteRow {
  siteId: string;
  siteName: string;
  ownerId: string;
  ownerName: string;
  sessionsCreated: number;
  ticketsIssued: number;
  sessionsCompleted: number;
  registeredUserCount: number;
  distinctGuestCount: number;
  activeUserCount: number;
  claimRate: number;
  completionRate: number;
  repeatRate: number;
}

/** Per-owner adoption figures. */
export interface AdoptionOwnerRow {
  ownerId: string;
  ownerName: string;
  siteCount: number;
  sessionsCreated: number;
  ticketsIssued: number;
  sessionsCompleted: number;
  registeredUserCount: number;
  distinctGuestCount: number;
  activeUserCount: number;
  claimRate: number;
  completionRate: number;
  repeatRate: number;
}

/** One month of the adoption trend. */
export interface AdoptionTrendRow {
  period: string;
  newDistinctPlates: number;
  sessions: number;
  ticketsIssued: number;
  sessionsCompleted: number;
}

/** `GET /admin/adoption` — docs §3.2. */
export interface AdoptionResponse {
  from: string;
  to: string;
  registeredUserCount: number;
  distinctGuestCount: number;
  activeUserCount: number;
  funnel: AdoptionFunnel;
  repeatRate: number;
  repeatPlateCount: number;
  registeredVsGuest: RegisteredVsGuest;
  bySite: AdoptionSiteRow[];
  byOwner: AdoptionOwnerRow[];
  monthlyTrend: AdoptionTrendRow[];
  /**
   * `intact` or `broken`. Present when the API can tell whether the plate
   * pepper changed inside the window (ADR-010); absent on older responses.
   */
  digestContinuity?: "intact" | "broken";
}

/** A site in the platform site list — docs §4. */
export interface AdminSite {
  id: string;
  name: string;
  code: string;
  status: "active" | "deactivated";
  currency: string;
  timeZone: string;
  owner: { id: string; displayName: string; email: string };
  activeSessionCount: number;
  createdAt: string;
}

/** `GET /admin/sites` — docs §4. */
export interface SitesResponse {
  sites: AdminSite[];
  page: PageInfo;
}

/** An owner in the platform owner list — docs §7. */
export interface AdminOwner {
  id: string;
  userId: string;
  email: string;
  displayName: string;
  suspended: boolean;
  siteCount: number;
  createdAt: string;
}

/** `GET /admin/owners` — docs §7. */
export interface OwnersResponse {
  owners: AdminOwner[];
  page: PageInfo;
}

/** A user in the platform user list — docs §10. */
export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  role: "super_admin" | "owner" | "guard" | "user";
  status: "active" | "suspended" | "pending";
  scopeKind: string;
  authzVersion: number;
  createdAt: string;
}

/** `GET /admin/users` — docs §10. */
export interface UsersResponse {
  users: AdminUser[];
  page: PageInfo;
}

/** One audit row — docs §12. */
export interface AdminAuditEntry {
  id: string;
  action: string;
  outcome: "SUCCESS" | "FAILURE" | "DENIED";
  actorUserId: string | null;
  actorRole: string | null;
  siteId: string | null;
  targetType: string | null;
  targetId: string | null;
  scope?: { kind?: string } | null;
  ipAddress: string | null;
  userAgent: string | null;
  requestId: string | null;
  createdAt: string;
}

/** `GET /admin/audit` — docs §12. */
export interface AuditResponse {
  entries: AdminAuditEntry[];
  page: PageInfo;
}

/** `POST /admin/audit/export` — docs §13. */
export interface AuditExportResponse {
  exportId: string;
  rowCount: number;
  format: "csv" | "json";
  downloadUrl: string;
  expiresAt: string;
}

/** The actions the console filters on — `AuditActionSchema`. */
export const AUDIT_ACTIONS = [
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
] as const;

/** An audit action value. */
export type AuditAction = (typeof AUDIT_ACTIONS)[number];

/** The three audit outcomes. */
export const AUDIT_OUTCOMES = ["SUCCESS", "FAILURE", "DENIED"] as const;

/** An audit outcome value. */
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

/** The three user roles the console can filter on — docs §10. */
export const USER_ROLES = ["super_admin", "owner", "guard", "user"] as const;

/** A user role value. */
export type UserRole = (typeof USER_ROLES)[number];
