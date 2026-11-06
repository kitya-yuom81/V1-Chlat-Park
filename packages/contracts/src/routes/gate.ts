import { z } from "zod";
import { ErrorResponseSchema, UuidSchema } from "../schemas/common.js";
import { ParkingSessionSchema } from "../schemas/parking.js";
import {
  ApproveExitRequestSchema,
  ConfirmGuestEntryRequestSchema,
  EntryScanResultSchema,
  ExitScanResultSchema,
  GateScanRequestSchema,
  GateTodayQuerySchema,
  GateListQuerySchema,
  GateListSchema,
  GateTodaySchema,
} from "../schemas/rider.js";
import { createRoute } from "./route.js";

/**
 * The gate: the guard's entry and exit scans (V1 rider flow, ADR-014 §3–§5).
 *
 * The rider shows a QR and the guard scans it — never the other way round.
 * Each refusal has its own error code, one per security state on the guard
 * tablet (`SCAN_*`).
 */

const errorResponse = { description: "Error", schema: ErrorResponseSchema };
const sessionIdParams = z.object({ sessionId: UuidSchema });

export const scanEntryRoute = createRoute({
  method: "post",
  path: "/gate/entry/scan",
  summary: "Scan a rider's QR at the entrance",
  description:
    "A member's SmartPass opens the session at once (ACTIVE). A guest's entry QR returns the " +
    "pending session for the guard to compare the plate and confirm. Refusals: SCAN_QR_INVALID, " +
    "SCAN_QR_EXPIRED, SCAN_ALREADY_CHECKED_IN, SCAN_MOTORCYCLE_NOT_VERIFIED, " +
    "SCAN_RIDER_NOT_AUTHORIZED.",
  tags: ["gate"],
  permissions: ["site.sessions.create"],
  body: GateScanRequestSchema,
  responses: {
    "200": { description: "The scan result", schema: EntryScanResultSchema },
    "400": errorResponse,
    "403": errorResponse,
    "409": errorResponse,
    "410": errorResponse,
  },
});

export const confirmGuestEntryRoute = createRoute({
  method: "post",
  path: "/gate/entry/guest/{sessionId}/confirm",
  summary: "Check in a guest",
  description: "The guard compared the plate. The session becomes ACTIVE and the fee clock starts.",
  tags: ["gate"],
  permissions: ["site.sessions.create"],
  params: sessionIdParams,
  body: ConfirmGuestEntryRequestSchema,
  responses: {
    "200": { description: "Checked in", schema: ParkingSessionSchema },
    "403": errorResponse,
    "404": errorResponse,
    "409": errorResponse,
  },
});

export const scanExitRoute = createRoute({
  method: "post",
  path: "/gate/exit/scan",
  summary: "Scan a rider's QR at the exit",
  description:
    "The same QR as at the entry: a member's SmartPass or a guest's QR (an older exit pass is " +
    "still accepted). Shows the rider (with their photo for a member), the motorcycle, the " +
    "duration, the fee and the payment status. Refusals: SCAN_QR_INVALID, SCAN_QR_EXPIRED, " +
    "SCAN_ALREADY_CHECKED_OUT, SCAN_UNPAID_FEE, SCAN_EXIT_PASS_LOST, " +
    "SCAN_RIDER_NOT_AUTHORIZED, EXIT_NOT_ACTIVE, EXIT_PAYMENT_PENDING.",
  tags: ["gate"],
  permissions: ["site.ticket.verify"],
  body: GateScanRequestSchema,
  responses: {
    "200": { description: "What to check", schema: ExitScanResultSchema },
    "400": errorResponse,
    "403": errorResponse,
    "409": errorResponse,
    "410": errorResponse,
  },
});

export const approveExitRoute = createRoute({
  method: "post",
  path: "/gate/exit/{sessionId}/approve",
  summary: "Approve the exit",
  description:
    "In one transaction: ACTIVE → EXIT_PENDING → COMPLETED, the fee snapshot, and the exit pass is " +
    "used up. A second approval with the same pass gets SCAN_ALREADY_CHECKED_OUT. When the " +
    "motorcycle does not match, the guard does not approve and calls a supervisor (manual " +
    "review is planned after the MVP).",
  tags: ["gate"],
  permissions: ["site.exit.complete"],
  idempotent: true,
  params: sessionIdParams,
  body: ApproveExitRequestSchema,
  responses: {
    "200": { description: "The completed session", schema: ParkingSessionSchema },
    "403": errorResponse,
    "404": errorResponse,
    "409": errorResponse,
  },
});

export const gateTodayRoute = createRoute({
  method: "get",
  path: "/gate/today",
  summary: "Today at a site (the guard dashboard)",
  description:
    "Entries and exits today in the site's time zone, motorcycles inside now, guests waiting at " +
    "the gate, member registrations waiting for a guard, and the latest activity.",
  tags: ["gate"],
  permissions: ["site.sessions.read"],
  query: GateTodayQuerySchema,
  responses: {
    "200": { description: "Today at the site", schema: GateTodaySchema },
    "400": errorResponse,
    "403": errorResponse,
  },
});

export const gateListRoute = createRoute({
  method: "get",
  path: "/gate/list",
  summary: "The motorcycles inside, or the guests waiting (the guard dashboard lists)",
  description:
    "`view=inside`: every motorcycle inside now, oldest first, with paid or not. " +
    "`view=waiting`: guests who made an entry QR in the last 24 hours and were not checked in. " +
    "Plates and member/guest only — no names.",
  tags: ["gate"],
  permissions: ["site.sessions.read"],
  query: GateListQuerySchema,
  responses: {
    "200": { description: "The list", schema: GateListSchema },
    "400": errorResponse,
    "403": errorResponse,
  },
});
