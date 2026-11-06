import { z } from "zod";
import { ErrorResponseSchema, SlugSchema, UuidSchema } from "../schemas/common.js";
import {
  KhqrIntentSchema,
  PaymentStatusResponseSchema,
  PlateParkingSchema,
  PlatePaymentLookupSchema,
  PlatePaymentStatusRequestSchema,
  PublicSiteSchema,
  TestBankConfirmRequestSchema,
} from "../schemas/rider.js";
import { createRoute } from "./route.js";

/**
 * Public routes of the V1 rider flow that belong to no rider in particular.
 *
 * - The poster and wall QR pages read a site's name and price by its code.
 * - The **test bank** is the MVP's stand-in for the KHQR provider (ADR-014
 *   §5): its confirmation step marks a payment PAID or FAILED, the way a bank
 *   callback will. It answers only while `PAYMENT_PROVIDER` is `test-bank`
 *   and never in production; the real provider replaces it later.
 */

const errorResponse = { description: "Error", schema: ErrorResponseSchema };

export const getPublicSiteRoute = createRoute({
  method: "get",
  path: "/public/sites/{siteCode}",
  summary: "A site's name and price, for the poster and wall pages",
  tags: ["public"],
  permissions: [],
  public: true,
  params: z.object({ siteCode: SlugSchema }),
  responses: {
    "200": { description: "The site", schema: PublicSiteSchema },
    "404": errorResponse,
  },
});

export const confirmTestBankPaymentRoute = createRoute({
  method: "post",
  path: "/payments/test-bank/{paymentId}/confirm",
  summary: "Test bank: confirm or fail a payment",
  description:
    "Development and demo only. Behaves like the bank's callback: PAID settles the payment and " +
    "lets the rider get the exit pass; FAILED marks it failed. Applying the same result twice " +
    "changes nothing.",
  tags: ["public"],
  permissions: [],
  public: true,
  rateLimitBucket: "test-bank",
  params: z.object({ paymentId: UuidSchema }),
  body: TestBankConfirmRequestSchema,
  responses: {
    "200": { description: "The payment", schema: PaymentStatusResponseSchema },
    "404": errorResponse,
    "409": errorResponse,
    "429": errorResponse,
  },
});

// ---------------------------------------------------------------------------
// Pay by plate: the "Pay here" poster on the wall
// ---------------------------------------------------------------------------

export const lookupPlateParkingRoute = createRoute({
  method: "post",
  path: "/pay-by-plate/lookup",
  summary: "Find a parked motorcycle by its plate",
  description:
    "For the wall poster: the site and the plate find the motorcycle parked there right now, " +
    "with its fee. Nothing private is returned. Rate-limited, so plates cannot be listed.",
  tags: ["public"],
  permissions: [],
  public: true,
  rateLimitBucket: "plate-lookup",
  body: PlatePaymentLookupSchema,
  responses: {
    "200": { description: "The parking and its fee", schema: PlateParkingSchema },
    "400": errorResponse,
    "404": errorResponse,
    "429": errorResponse,
  },
});

export const payByPlateRoute = createRoute({
  method: "post",
  path: "/pay-by-plate/pay",
  summary: "Pay a parked motorcycle's fee by KHQR",
  description:
    "Paying only settles the fee; leaving still needs the rider's QR and the guard. " +
    "Asking again while a payment is pending returns the same intent.",
  tags: ["public"],
  permissions: [],
  public: true,
  rateLimitBucket: "plate-lookup",
  idempotent: true,
  body: PlatePaymentLookupSchema,
  responses: {
    "201": { description: "The KHQR to scan", schema: KhqrIntentSchema },
    "404": errorResponse,
    "409": errorResponse,
    "429": errorResponse,
    "502": errorResponse,
  },
});

export const getPlatePaymentRoute = createRoute({
  method: "post",
  path: "/pay-by-plate/status",
  summary: "The state of a payment started from the wall",
  tags: ["public"],
  permissions: [],
  public: true,
  rateLimitBucket: "plate-pay",
  body: PlatePaymentStatusRequestSchema,
  responses: {
    "200": { description: "The payment", schema: PaymentStatusResponseSchema },
    "404": errorResponse,
    "429": errorResponse,
  },
});
