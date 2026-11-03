import { z } from "zod";
import { ErrorResponseSchema, UuidSchema } from "../schemas/common.js";
import {
  ApproveDeviceLinkRequestSchema,
  ApproveRegistrationRequestSchema,
  DeviceLinkPreviewSchema,
  ListRegistrationsQuerySchema,
  RegistrationRequestSchema,
  RejectRegistrationRequestSchema,
  ScanDeviceLinkRequestSchema,
  ScanRegistrationRequestSchema,
  SiteQuerySchema,
} from "../schemas/rider.js";
import { createRoute } from "./route.js";

/**
 * The guard's identity checks (V1 rider flow, ADR-014 §2): reviewing member
 * registrations, and approving a member's new phone.
 *
 * Every route names the site the guard is working at (`siteId` in the body or
 * the query), so the site lock applies: a guard verifies only at a site they
 * are assigned to, and the decision records that site.
 */

const errorResponse = { description: "Error", schema: ErrorResponseSchema };
const registrationIdParams = z.object({ registrationId: UuidSchema });
const deviceLinkIdParams = z.object({ deviceLinkId: UuidSchema });

export const listRegistrationsRoute = createRoute({
  method: "get",
  path: "/registrations",
  summary: "The registration requests list",
  description: "PENDING requests by default, oldest first. `search` matches a name or a plate.",
  tags: ["registrations"],
  permissions: ["site.riders.verify"],
  query: ListRegistrationsQuerySchema,
  responses: {
    "200": {
      description: "The requests",
      schema: z.object({
        data: z.array(RegistrationRequestSchema),
        page: z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() }),
      }),
    },
    "403": errorResponse,
  },
});

export const scanRegistrationRoute = createRoute({
  method: "post",
  path: "/registrations/scan",
  summary: "Scan a member's registration QR",
  description: "Opens the request the QR belongs to. SCAN_QR_INVALID or SCAN_QR_EXPIRED otherwise.",
  tags: ["registrations"],
  permissions: ["site.riders.verify"],
  body: ScanRegistrationRequestSchema,
  responses: {
    "200": { description: "The request", schema: RegistrationRequestSchema },
    "403": errorResponse,
    "404": errorResponse,
    "410": errorResponse,
  },
});

export const getRegistrationRoute = createRoute({
  method: "get",
  path: "/registrations/{registrationId}",
  summary: "One registration request",
  tags: ["registrations"],
  permissions: ["site.riders.verify"],
  params: registrationIdParams,
  query: SiteQuerySchema,
  responses: {
    "200": { description: "The request", schema: RegistrationRequestSchema },
    "403": errorResponse,
    "404": errorResponse,
  },
});

export const getRegistrationPhotoRoute = createRoute({
  method: "get",
  path: "/registrations/{registrationId}/photos/{kind}",
  summary: "A photo for the review: the rider or the motorcycle",
  description: "Returns the image (`image/jpeg` or `image/png`). Never cached by a shared cache.",
  tags: ["registrations"],
  permissions: ["site.riders.verify"],
  params: z.object({ registrationId: UuidSchema, kind: z.enum(["rider", "motorcycle"]) }),
  query: SiteQuerySchema,
  responses: {
    "200": { description: "The image" },
    "403": errorResponse,
    "404": errorResponse,
  },
});

export const approveRegistrationRoute = createRoute({
  method: "post",
  path: "/registrations/{registrationId}/approve",
  summary: "Approve a registration",
  description:
    "Every checklist item must be ticked. The member's SmartPass works at every site from now on.",
  tags: ["registrations"],
  permissions: ["site.riders.verify"],
  params: registrationIdParams,
  body: ApproveRegistrationRequestSchema,
  responses: {
    "200": { description: "Approved", schema: RegistrationRequestSchema },
    "400": errorResponse,
    "403": errorResponse,
    "404": errorResponse,
    "409": errorResponse,
  },
});

export const rejectRegistrationRoute = createRoute({
  method: "post",
  path: "/registrations/{registrationId}/reject",
  summary: "Reject a registration",
  description: "A reason is required; the member sees it.",
  tags: ["registrations"],
  permissions: ["site.riders.verify"],
  params: registrationIdParams,
  body: RejectRegistrationRequestSchema,
  responses: {
    "200": { description: "Rejected", schema: RegistrationRequestSchema },
    "400": errorResponse,
    "403": errorResponse,
    "404": errorResponse,
    "409": errorResponse,
  },
});

export const scanDeviceLinkRoute = createRoute({
  method: "post",
  path: "/guard/device-links/scan",
  summary: "Scan a member's new-phone QR",
  description: "Shows the member's verified profile and motorcycles so the guard can check them.",
  tags: ["registrations"],
  permissions: ["site.riders.verify"],
  body: ScanDeviceLinkRequestSchema,
  responses: {
    "200": { description: "The member to check", schema: DeviceLinkPreviewSchema },
    "403": errorResponse,
    "404": errorResponse,
    "410": errorResponse,
  },
});

export const approveDeviceLinkRoute = createRoute({
  method: "post",
  path: "/guard/device-links/{deviceLinkId}/approve",
  summary: "Approve a member's new phone",
  description:
    "The new phone's next poll receives the session tokens. Optionally signs the member out of " +
    "every other browser (a lost phone).",
  tags: ["registrations"],
  permissions: ["site.riders.verify"],
  params: deviceLinkIdParams,
  body: ApproveDeviceLinkRequestSchema,
  responses: {
    "204": { description: "Approved" },
    "403": errorResponse,
    "404": errorResponse,
    "410": errorResponse,
  },
});
