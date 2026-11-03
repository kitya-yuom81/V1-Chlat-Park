import { ErrorResponseSchema } from "../schemas/common.js";
import {
  AdminAdoptionQuerySchema,
  AdminAdoptionSchema,
  AdminAuditQuerySchema,
  AdminAuditResponseSchema,
  AdminListOwnersQuerySchema,
  AdminListSitesQuerySchema,
  AdminOwnersResponseSchema,
  AdminRangeQuerySchema,
  AdminRevenueSchema,
  AdminSitesResponseSchema,
} from "../schemas/admin.js";
import { createRoute } from "./route.js";

/**
 * The admin console's read endpoints (`docs/admin-api-contract.md`).
 *
 * Every route is **platform-scoped**: only a super admin holds the
 * `platform.*` permissions, so anybody else gets 403. Every report is an
 * aggregate: no plate and no plate digest leaves the API (ADMIN-004).
 */

const errorResponse = { description: "Error", schema: ErrorResponseSchema };

export const adminRevenueRoute = createRoute({
  method: "get",
  path: "/admin/revenue",
  summary: "The revenue panel",
  description:
    "Collected, exempt and voided money and failed payments, per currency, site, owner and day. " +
    "The period defaults to the last 30 days and is at most 366 days.",
  tags: ["admin"],
  permissions: ["platform.revenue.read"],
  query: AdminRangeQuerySchema,
  responses: {
    "200": { description: "The revenue", schema: AdminRevenueSchema },
    "400": errorResponse,
    "403": errorResponse,
  },
});

export const adminAdoptionRoute = createRoute({
  method: "get",
  path: "/admin/adoption",
  summary: "The adoption panel",
  description:
    "Members, distinct plates, the entry → check-in → exit funnel, repeat use, entry methods, per " +
    "site and over time. Aggregates only: no plate is returned.",
  tags: ["admin"],
  permissions: ["platform.analytics.read"],
  query: AdminAdoptionQuerySchema,
  responses: {
    "200": { description: "The adoption figures", schema: AdminAdoptionSchema },
    "400": errorResponse,
    "403": errorResponse,
  },
});

export const adminListSitesRoute = createRoute({
  method: "get",
  path: "/admin/sites",
  summary: "Every site on the platform",
  tags: ["admin"],
  permissions: ["platform.sites.read"],
  query: AdminListSitesQuerySchema,
  responses: {
    "200": { description: "The sites", schema: AdminSitesResponseSchema },
    "400": errorResponse,
    "403": errorResponse,
  },
});

export const adminListOwnersRoute = createRoute({
  method: "get",
  path: "/admin/owners",
  summary: "Every parking owner",
  tags: ["admin"],
  permissions: ["platform.owners.read"],
  query: AdminListOwnersQuerySchema,
  responses: {
    "200": { description: "The owners", schema: AdminOwnersResponseSchema },
    "400": errorResponse,
    "403": errorResponse,
  },
});

export const adminAuditRoute = createRoute({
  method: "get",
  path: "/admin/audit",
  summary: "The audit log",
  description: "Newest first; the last 7 days by default.",
  tags: ["admin"],
  permissions: ["platform.audit.read"],
  query: AdminAuditQuerySchema,
  responses: {
    "200": { description: "The entries", schema: AdminAuditResponseSchema },
    "400": errorResponse,
    "403": errorResponse,
  },
});
