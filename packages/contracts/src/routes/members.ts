import { z } from "zod";
import { ErrorResponseSchema, PaginationQuerySchema, UuidSchema } from "../schemas/common.js";
import { ParkingSessionSchema } from "../schemas/parking.js";
import {
  AddMotorcycleRequestSchema,
  ExitPassSchema,
  FeeQuoteSchema,
  KhqrIntentSchema,
  MemberDashboardSchema,
  MemberProfileSchema,
  PaymentStatusResponseSchema,
  PollDeviceLinkRequestSchema,
  PollDeviceLinkResponseSchema,
  RegisterMemberRequestSchema,
  RegisterMemberResponseSchema,
  RegistrationWithQrSchema,
  SmartPassSchema,
  StartDeviceLinkRequestSchema,
  StartDeviceLinkResponseSchema,
  UpdateMemberRequestSchema,
} from "../schemas/rider.js";
import { createRoute } from "./route.js";

/**
 * Member routes (V1 rider flow, ADR-014).
 *
 * A member types their phone number once, when they register, and the
 * browser stays signed in. A new phone signs in through a device QR a guard
 * approves. Everything under `/members/me` acts on the caller's own account
 * only.
 */

const errorResponse = { description: "Error", schema: ErrorResponseSchema };
const registrationIdParams = z.object({ registrationId: UuidSchema });
const sessionIdParams = z.object({ sessionId: UuidSchema });
const paymentIdParams = z.object({ paymentId: UuidSchema });

// --- registration and sign-in ----------------------------------------------

export const registerMemberRoute = createRoute({
  method: "post",
  path: "/members/register",
  summary: "Register as a member",
  description:
    "The Figma onboarding in one request: phone, profile, and a new motorcycle or the plate of a " +
    "motorcycle to share. Creates the member, a PENDING registration and a one-time registration " +
    "QR, and signs this browser in (tokens in the body and as cookies). There is no password and no " +
    "PIN. A phone number that is already registered gets MEMBER_PHONE_TAKEN; a plate that is " +
    "already registered gets MOTORCYCLE_ALREADY_REGISTERED (send `sharePlateId` to share it).",
  tags: ["members"],
  permissions: [],
  public: true,
  rateLimitBucket: "member-register",
  body: RegisterMemberRequestSchema,
  responses: {
    "201": { description: "Registered and signed in", schema: RegisterMemberResponseSchema },
    "400": errorResponse,
    "409": errorResponse,
    "429": errorResponse,
  },
});

export const startDeviceLinkRoute = createRoute({
  method: "post",
  path: "/members/device-link",
  summary: "Start signing in on a new phone",
  description:
    "Returns a one-time device QR for a guard to scan, and a poll token this browser keeps. The " +
    "response looks the same whether the phone number is registered or not.",
  tags: ["members"],
  permissions: [],
  public: true,
  rateLimitBucket: "device-link",
  body: StartDeviceLinkRequestSchema,
  responses: {
    "201": { description: "Device QR issued", schema: StartDeviceLinkResponseSchema },
    "400": errorResponse,
    "429": errorResponse,
  },
});

export const pollDeviceLinkRoute = createRoute({
  method: "post",
  path: "/members/device-link/poll",
  summary: "Check whether a guard approved this phone",
  description:
    "Returns PENDING until a guard approves, then APPROVED with the session tokens — exactly once — " +
    "and sets the cookies. EXPIRED when the device QR ran out.",
  tags: ["members"],
  permissions: [],
  public: true,
  rateLimitBucket: "device-link",
  body: PollDeviceLinkRequestSchema,
  responses: {
    "200": { description: "The link state", schema: PollDeviceLinkResponseSchema },
    "400": errorResponse,
    "429": errorResponse,
  },
});

// --- profile ---------------------------------------------------------------

export const getMemberDashboardRoute = createRoute({
  method: "get",
  path: "/members/me",
  summary: "The member's home screen",
  description: "Profile, registrations with their status, and the open parking session if any.",
  tags: ["members"],
  permissions: ["account.profile.manage"],
  responses: {
    "200": { description: "The dashboard", schema: MemberDashboardSchema },
    "401": errorResponse,
    "403": errorResponse,
  },
});

export const updateMemberRoute = createRoute({
  method: "patch",
  path: "/members/me",
  summary: "Update the member's profile",
  tags: ["members"],
  permissions: ["account.profile.manage"],
  body: UpdateMemberRequestSchema,
  responses: {
    "200": { description: "The updated profile", schema: MemberProfileSchema },
    "400": errorResponse,
    "401": errorResponse,
  },
});

export const uploadMemberPhotoRoute = createRoute({
  method: "put",
  path: "/members/me/photo",
  summary: "Upload the member's photo",
  description:
    "`multipart/form-data` with one field, `photo` (JPEG or PNG, at most 5 MB). Replaces the " +
    "previous photo. The photo is private: only a guard reviewing this member can see it.",
  tags: ["members"],
  permissions: ["account.profile.manage"],
  responses: {
    "200": { description: "The updated profile", schema: MemberProfileSchema },
    "400": errorResponse,
    "413": errorResponse,
    "415": errorResponse,
  },
});

/** The member's own photo, to show on their profile (Day 19). */
export const getMemberPhotoRoute = createRoute({
  method: "get",
  path: "/members/me/photo",
  summary: "The member's own photo",
  description:
    "Returns the image (`image/jpeg` or `image/png`), only to the member it belongs to. " +
    "Never cached by a shared cache.",
  tags: ["members"],
  permissions: ["account.profile.manage"],
  responses: {
    "200": { description: "The image" },
    "404": errorResponse,
  },
});

// --- motorcycles and registrations -----------------------------------------

export const addMotorcycleRoute = createRoute({
  method: "post",
  path: "/members/me/motorcycles",
  summary: "Register another motorcycle, or share one",
  tags: ["members"],
  permissions: ["account.motorcycles.manage"],
  body: AddMotorcycleRequestSchema,
  responses: {
    "201": { description: "A new PENDING registration", schema: RegistrationWithQrSchema },
    "400": errorResponse,
    "404": errorResponse,
    "409": errorResponse,
  },
});

export const uploadMotorcyclePhotoRoute = createRoute({
  method: "put",
  path: "/members/me/registrations/{registrationId}/photo",
  summary: "Upload the motorcycle's photo",
  description:
    "`multipart/form-data` with one field, `photo` (JPEG or PNG, at most 5 MB). Only the member " +
    "who registered the motorcycle may set its photo.",
  tags: ["members"],
  permissions: ["account.motorcycles.manage"],
  params: registrationIdParams,
  responses: {
    "200": { description: "Saved", schema: RegistrationWithQrSchema.shape.registration },
    "400": errorResponse,
    "404": errorResponse,
    "413": errorResponse,
    "415": errorResponse,
  },
});

/** The photo of a motorcycle the member rides, to show on their card (Day 19). */
export const getMotorcyclePhotoRoute = createRoute({
  method: "get",
  path: "/members/me/registrations/{registrationId}/photo",
  summary: "The photo of the member's motorcycle",
  description:
    "Returns the image (`image/jpeg` or `image/png`) for a registration of this member. " +
    "Never cached by a shared cache.",
  tags: ["members"],
  permissions: ["account.motorcycles.manage"],
  params: registrationIdParams,
  responses: {
    "200": { description: "The image" },
    "404": errorResponse,
  },
});

export const renewRegistrationQrRoute = createRoute({
  method: "post",
  path: "/members/me/registrations/{registrationId}/qr",
  summary: "Get a new registration QR",
  description: "For a PENDING registration whose QR expired. The previous QR stops working.",
  tags: ["members"],
  permissions: ["account.motorcycles.manage"],
  params: registrationIdParams,
  responses: {
    "200": { description: "A new QR", schema: RegistrationWithQrSchema },
    "404": errorResponse,
    "409": errorResponse,
  },
});

// --- SmartPass -------------------------------------------------------------

export const listSmartPassesRoute = createRoute({
  method: "get",
  path: "/members/me/smartpass",
  summary: "Show the member's SmartPass",
  description:
    "One SmartPass per APPROVED motorcycle. The QR stays the same until the member changes it.",
  tags: ["members"],
  permissions: ["account.motorcycles.manage"],
  responses: {
    "200": { description: "The SmartPasses", schema: z.object({ data: z.array(SmartPassSchema) }) },
    "401": errorResponse,
  },
});

export const changeSmartPassRoute = createRoute({
  method: "post",
  path: "/members/me/smartpass/{registrationId}/change",
  summary: "Change the SmartPass QR",
  description: "Issues a new SmartPass QR; the old one stops working at once.",
  tags: ["members"],
  permissions: ["account.motorcycles.manage"],
  params: registrationIdParams,
  responses: {
    "200": { description: "The new SmartPass", schema: SmartPassSchema },
    "404": errorResponse,
    "409": errorResponse,
  },
});

// --- sessions, fee, payment and exit pass ----------------------------------

export const listMemberSessionsRoute = createRoute({
  method: "get",
  path: "/members/me/sessions",
  summary: "The member's parking history",
  tags: ["members"],
  permissions: ["account.sessions.read"],
  query: PaginationQuerySchema,
  responses: {
    "200": {
      description: "The member's sessions, newest first",
      schema: z.object({
        data: z.array(ParkingSessionSchema),
        page: z.object({ nextCursor: z.string().nullable(), hasMore: z.boolean() }),
      }),
    },
    "400": errorResponse,
  },
});

export const getMemberSessionRoute = createRoute({
  method: "get",
  path: "/members/me/sessions/{sessionId}",
  summary: "One of the member's parking sessions",
  tags: ["members"],
  permissions: ["account.sessions.read"],
  params: sessionIdParams,
  responses: {
    "200": { description: "The session", schema: ParkingSessionSchema },
    "404": errorResponse,
  },
});

export const getMemberFeeRoute = createRoute({
  method: "get",
  path: "/members/me/sessions/{sessionId}/fee",
  summary: "The fee for an open session, right now",
  tags: ["members"],
  permissions: ["account.sessions.read"],
  params: sessionIdParams,
  responses: {
    "200": { description: "The fee", schema: FeeQuoteSchema },
    "404": errorResponse,
    "409": errorResponse,
  },
});

export const payMemberSessionRoute = createRoute({
  method: "post",
  path: "/members/me/sessions/{sessionId}/pay",
  summary: "Pay the parking fee by KHQR",
  description:
    "Creates a KHQR payment intent for the current fee. Asking again while one is pending returns " +
    "the same intent.",
  tags: ["members"],
  permissions: ["account.payments.create"],
  idempotent: true,
  params: sessionIdParams,
  responses: {
    "201": { description: "The KHQR to scan", schema: KhqrIntentSchema },
    "404": errorResponse,
    "409": errorResponse,
    "502": errorResponse,
  },
});

export const getMemberPaymentRoute = createRoute({
  method: "get",
  path: "/members/me/payments/{paymentId}",
  summary: "The state of a payment",
  tags: ["members"],
  permissions: ["account.payments.create"],
  params: paymentIdParams,
  responses: {
    "200": { description: "The payment", schema: PaymentStatusResponseSchema },
    "404": errorResponse,
  },
});

export const issueMemberExitPassRoute = createRoute({
  method: "post",
  path: "/members/me/sessions/{sessionId}/exit-pass",
  summary: "Get the exit pass",
  description:
    "Only after the payment is PAID. Asking again issues a new pass and the previous one stops " +
    "working.",
  tags: ["members"],
  permissions: ["account.payments.create"],
  params: sessionIdParams,
  responses: {
    "201": { description: "The exit pass", schema: ExitPassSchema },
    "404": errorResponse,
    "409": errorResponse,
  },
});
