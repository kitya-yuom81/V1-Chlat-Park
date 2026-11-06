import type { Route } from "./route.js";
import { loginRoute, logoutRoute, meRoute, mySitesRoute, refreshRoute } from "./auth.js";
import {
  activateSessionRoute,
  cancelSessionRoute,
  createSessionRoute,
  getSessionRoute,
  listSessionsRoute,
} from "./sessions.js";
import { livenessRoute, readinessRoute } from "./health.js";
import {
  addMotorcycleRoute,
  changeSmartPassRoute,
  getMemberDashboardRoute,
  getMemberFeeRoute,
  getMemberPaymentRoute,
  getMemberSessionRoute,
  issueMemberExitPassRoute,
  listMemberSessionsRoute,
  listSmartPassesRoute,
  payMemberSessionRoute,
  pollDeviceLinkRoute,
  registerMemberRoute,
  renewRegistrationQrRoute,
  startDeviceLinkRoute,
  updateMemberRoute,
  uploadMemberPhotoRoute,
  getMemberPhotoRoute,
  uploadMotorcyclePhotoRoute,
  getMotorcyclePhotoRoute,
} from "./members.js";
import {
  approveDeviceLinkRoute,
  approveRegistrationRoute,
  getRegistrationPhotoRoute,
  getRegistrationRoute,
  listRegistrationsRoute,
  rejectRegistrationRoute,
  scanDeviceLinkRoute,
  scanRegistrationRoute,
} from "./registrations.js";
import {
  approveExitRoute,
  confirmGuestEntryRoute,
  gateTodayRoute,
  gateListRoute,
  scanEntryRoute,
  scanExitRoute,
} from "./gate.js";
import {
  createGuestEntryRoute,
  getGuestFeeRoute,
  getGuestPaymentRoute,
  getGuestSessionRoute,
  issueGuestExitPassRoute,
  payGuestSessionRoute,
  recoverGuestRoute,
  renewGuestEntryQrRoute,
} from "./guest.js";
import {
  confirmTestBankPaymentRoute,
  getPlatePaymentRoute,
  getPublicSiteRoute,
  lookupPlateParkingRoute,
  payByPlateRoute,
} from "./public.js";
import {
  adminAdoptionRoute,
  adminAuditRoute,
  adminListOwnersRoute,
  adminListSitesRoute,
  adminRevenueRoute,
} from "./admin.js";

/**
 * The route registry.
 *
 * This is the single list of every API route. The OpenAPI document is
 * generated from it, and the API's route-audit test walks it to assert that
 * every route declares a permission or is on the public allowlist.
 *
 * Only routes the API really serves belong here: the API's e2e test
 * (`apps/api/test/route-contract.e2e.test.ts`) fails when a route is listed
 * but not built, or built but not listed. A planned route is added on the day
 * its controller is written, never before.
 */
export const ROUTES: readonly Route[] = [
  // --- auth ---------------------------------------------------------------
  loginRoute,
  refreshRoute,
  logoutRoute,
  meRoute,
  mySitesRoute,

  // --- parking sessions (the owner's and the guard's session list) --------
  listSessionsRoute,
  createSessionRoute,
  getSessionRoute,
  activateSessionRoute,
  cancelSessionRoute,

  // --- health -------------------------------------------------------------
  livenessRoute,
  readinessRoute,

  // --- V1: members (ADR-014) ----------------------------------------------
  registerMemberRoute,
  startDeviceLinkRoute,
  pollDeviceLinkRoute,
  getMemberDashboardRoute,
  updateMemberRoute,
  uploadMemberPhotoRoute,
  getMemberPhotoRoute,
  addMotorcycleRoute,
  uploadMotorcyclePhotoRoute,
  getMotorcyclePhotoRoute,
  renewRegistrationQrRoute,
  listSmartPassesRoute,
  changeSmartPassRoute,
  listMemberSessionsRoute,
  getMemberSessionRoute,
  getMemberFeeRoute,
  payMemberSessionRoute,
  getMemberPaymentRoute,
  issueMemberExitPassRoute,

  // --- V1: the guard's identity checks ------------------------------------
  listRegistrationsRoute,
  scanRegistrationRoute,
  getRegistrationRoute,
  getRegistrationPhotoRoute,
  approveRegistrationRoute,
  rejectRegistrationRoute,
  scanDeviceLinkRoute,
  approveDeviceLinkRoute,

  // --- V1: the gate --------------------------------------------------------
  scanEntryRoute,
  confirmGuestEntryRoute,
  scanExitRoute,
  approveExitRoute,
  gateTodayRoute,
  gateListRoute,

  // --- V1: guests ----------------------------------------------------------
  createGuestEntryRoute,
  getGuestSessionRoute,
  renewGuestEntryQrRoute,
  recoverGuestRoute,
  getGuestFeeRoute,
  payGuestSessionRoute,
  getGuestPaymentRoute,
  issueGuestExitPassRoute,

  // --- V1: public ----------------------------------------------------------
  getPublicSiteRoute,
  confirmTestBankPaymentRoute,
  lookupPlateParkingRoute,
  payByPlateRoute,
  getPlatePaymentRoute,

  // The admin console's read endpoints (docs/admin-api-contract.md).
  adminRevenueRoute,
  adminAdoptionRoute,
  adminListSitesRoute,
  adminListOwnersRoute,
  adminAuditRoute,
] as const;

/**
 * The public-route allowlist.
 *
 * A route marked `public: true` must appear here, and a route that appears
 * here must be marked public. The API's route audit checks both directions —
 * adding a public route is a security-relevant change.
 *
 * This mirrors the reviewed allowlist in
 * `specs/architecture/rbac-design.md` §6.2.
 */
export const PUBLIC_ROUTE_ALLOWLIST: readonly string[] = [
  "POST /auth/login",
  "POST /auth/refresh",
  "GET /health/live",
  "GET /health/ready",

  // V1 (ADR-014). A member registers without an account yet; a new phone
  // signs in through a guard; a guest has no account at all and proves the
  // session with the guest credential in the body. Every route with a body
  // has its own rate-limit bucket.
  "POST /members/register",
  "POST /members/device-link",
  "POST /members/device-link/poll",
  "POST /guest/entries",
  "POST /guest/session",
  "POST /guest/entries/qr",
  "POST /guest/recover",
  "POST /guest/fee",
  "POST /guest/pay",
  "POST /guest/payment-status",
  "POST /guest/exit-pass",
  "GET /public/sites/{siteCode}",
  "POST /payments/test-bank/{paymentId}/confirm",
  // The "Pay here" wall poster (Day 19): site + plate, rate-limited.
  "POST /pay-by-plate/lookup",
  "POST /pay-by-plate/pay",
  "POST /pay-by-plate/status",
] as const;

/** A route's stable identifier, e.g. `POST /parking-sessions`. */
export function routeKey(route: Pick<Route, "method" | "path">): string {
  return `${route.method.toUpperCase()} ${route.path}`;
}

/** Find a route by its method and path. */
export function findRoute(method: string, path: string): Route | undefined {
  const upper = method.toUpperCase();
  return ROUTES.find((route) => route.method === upper && route.path === path);
}
