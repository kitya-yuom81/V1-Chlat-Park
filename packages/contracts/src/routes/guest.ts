import { z } from "zod";
import { ErrorResponseSchema } from "../schemas/common.js";
import {
  CreateGuestEntryRequestSchema,
  CreateGuestEntryResponseSchema,
  ExitPassSchema,
  FeeQuoteSchema,
  GuestCredentialRequestSchema,
  GuestPaymentStatusRequestSchema,
  GuestSessionSchema,
  IssuedQrSchema,
  KhqrIntentSchema,
  PaymentStatusResponseSchema,
  RecoverGuestRequestSchema,
  RecoverGuestResponseSchema,
} from "../schemas/rider.js";
import { createRoute } from "./route.js";

/**
 * Guest routes (V1 rider flow, ADR-014 §4).
 *
 * A guest has no account. Entry returns a **guest credential** — a secret the
 * browser keeps — and every later action presents it in the request body
 * (never in a URL, so it never lands in a log). The routes are public, and
 * each one is rate-limited.
 *
 * The wall QR at the exit opens the payment page: a member pays with their
 * signed-in browser, a guest with the credential in theirs, and a guest who
 * lost it recovers with the plate and the recovery code (`/guest/recover`).
 */

const errorResponse = { description: "Error", schema: ErrorResponseSchema };

export const createGuestEntryRoute = createRoute({
  method: "post",
  path: "/guest/entries",
  summary: "Park as a guest",
  description:
    "The guest typed their plate on the poster page. Creates the session (waiting for the guard's " +
    "check-in) and returns the entry QR, the guest credential and the recovery code — each once.",
  tags: ["guest"],
  permissions: [],
  public: true,
  rateLimitBucket: "guest-entry",
  body: CreateGuestEntryRequestSchema,
  responses: {
    "201": { description: "The entry QR and credential", schema: CreateGuestEntryResponseSchema },
    "400": errorResponse,
    "404": errorResponse,
    "409": errorResponse,
    "429": errorResponse,
  },
});

export const getGuestSessionRoute = createRoute({
  method: "post",
  path: "/guest/session",
  summary: "The guest's parking",
  description: "Status, entry time, fee so far and payment status.",
  tags: ["guest"],
  permissions: [],
  public: true,
  rateLimitBucket: "guest",
  body: GuestCredentialRequestSchema,
  responses: {
    "200": { description: "The guest's parking", schema: GuestSessionSchema },
    "401": errorResponse,
    "429": errorResponse,
  },
});

export const renewGuestEntryQrRoute = createRoute({
  method: "post",
  path: "/guest/entries/qr",
  summary: "Get a new guest QR",
  description:
    "Before check-in: a new entry QR when the old one expired. After check-in: a new QR for " +
    "the exit (the guest's QR lasts until check-out). Either way the old QR stops working.",
  tags: ["guest"],
  permissions: [],
  public: true,
  rateLimitBucket: "guest",
  body: GuestCredentialRequestSchema,
  responses: {
    "200": { description: "A new entry QR", schema: z.object({ entryQr: IssuedQrSchema }) },
    "401": errorResponse,
    "409": errorResponse,
    "429": errorResponse,
  },
});

export const recoverGuestRoute = createRoute({
  method: "post",
  path: "/guest/recover",
  summary: "Recover a guest's parking",
  description:
    "The plate and the recovery code issue a new credential for the open session; the old " +
    "credential stops working. Strictly rate-limited.",
  tags: ["guest"],
  permissions: [],
  public: true,
  rateLimitBucket: "guest-recover",
  body: RecoverGuestRequestSchema,
  responses: {
    "200": { description: "A new credential", schema: RecoverGuestResponseSchema },
    "400": errorResponse,
    "401": errorResponse,
    "429": errorResponse,
  },
});

export const getGuestFeeRoute = createRoute({
  method: "post",
  path: "/guest/fee",
  summary: "The guest's fee, right now",
  tags: ["guest"],
  permissions: [],
  public: true,
  rateLimitBucket: "guest",
  body: GuestCredentialRequestSchema,
  responses: {
    "200": { description: "The fee", schema: FeeQuoteSchema },
    "401": errorResponse,
    "409": errorResponse,
    "429": errorResponse,
  },
});

export const payGuestSessionRoute = createRoute({
  method: "post",
  path: "/guest/pay",
  summary: "Pay the guest's fee by KHQR",
  description: "Asking again while a payment is pending returns the same intent.",
  tags: ["guest"],
  permissions: [],
  public: true,
  rateLimitBucket: "guest",
  idempotent: true,
  body: GuestCredentialRequestSchema,
  responses: {
    "201": { description: "The KHQR to scan", schema: KhqrIntentSchema },
    "401": errorResponse,
    "409": errorResponse,
    "429": errorResponse,
    "502": errorResponse,
  },
});

export const getGuestPaymentRoute = createRoute({
  method: "post",
  path: "/guest/payment-status",
  summary: "The state of the guest's payment",
  tags: ["guest"],
  permissions: [],
  public: true,
  rateLimitBucket: "guest",
  body: GuestPaymentStatusRequestSchema,
  responses: {
    "200": { description: "The payment", schema: PaymentStatusResponseSchema },
    "401": errorResponse,
    "404": errorResponse,
    "429": errorResponse,
  },
});

export const issueGuestExitPassRoute = createRoute({
  method: "post",
  path: "/guest/exit-pass",
  summary: "Get the guest's exit pass",
  description:
    "Only after the payment is PAID. Asking again issues a new pass and the previous one stops " +
    "working.",
  tags: ["guest"],
  permissions: [],
  public: true,
  rateLimitBucket: "guest",
  body: GuestCredentialRequestSchema,
  responses: {
    "201": { description: "The exit pass", schema: ExitPassSchema },
    "401": errorResponse,
    "409": errorResponse,
    "429": errorResponse,
  },
});
