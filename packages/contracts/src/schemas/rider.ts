import { z } from "zod";
import {
  AmountMinorSchema,
  CurrencyCodeSchema,
  IsoDateTimeSchema,
  PhoneSchema,
  PlateIdSchema,
  SlugSchema,
  UuidSchema,
} from "./common.js";
import { OptionalProvinceSchema } from "../province.js";
import { LoginResponseSchema } from "./auth.js";
import { ParkingSessionSchema, SessionEntryMethodSchema, SessionStatusSchema } from "./parking.js";
import { PaymentStatusSchema } from "./payment.js";

/**
 * The V1 rider flow (ADR-014): members, guests, the guard's scans, KHQR
 * payment and the exit pass.
 *
 * Every secret a client receives here (a registration QR, a device QR, a
 * guest entry QR, a guest credential, an exit pass) is an opaque token: it is
 * returned once and the server keeps only its SHA-256. The SmartPass is the
 * one exception — it must be shown again and again — so it is a signed value
 * the server can recompute, never a stored secret.
 */

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

/** An opaque one-time token: 32 random bytes, base64url (43 characters). */
export const OpaqueTokenSchema = z
  .string()
  .regex(/^[A-Za-z0-9_-]{43}$/, "Expected a 43-character opaque token");

/** A QR the client renders. The value is shown once unless stated otherwise. */
export const IssuedQrSchema = z.object({
  token: OpaqueTokenSchema,
  expiresAt: IsoDateTimeSchema,
});
export type IssuedQr = z.infer<typeof IssuedQrSchema>;

/** A free-text field typed by a rider: trimmed, never empty. */
const riderText = (max: number) => z.string().trim().min(1).max(max);

/** A guard's reason: mandatory, trimmed, at most 500 characters. */
const reasonSchema = z.string().trim().min(1, "A reason is required").max(500);

/** The motorcycle details a member types (the Figma "Register motorcycle" step). */
export const MotorcycleInputSchema = z.object({
  plateId: PlateIdSchema,
  /** The plate's province; Phnom Penh when left out. */
  plateProvince: OptionalProvinceSchema,
  brand: riderText(60),
  model: riderText(60),
  colour: riderText(40),
});
export type MotorcycleInput = z.infer<typeof MotorcycleInputSchema>;

/** A registered motorcycle, as a member or a guard sees it. */
export const MotorcycleSchema = z.object({
  id: UuidSchema,
  plateIdOriginal: PlateIdSchema,
  /** The plate's province code, e.g. `PP` (Phnom Penh). */
  plateProvince: z.string(),
  brand: z.string(),
  model: z.string(),
  colour: z.string(),
  hasPhoto: z.boolean(),
});
export type Motorcycle = z.infer<typeof MotorcycleSchema>;

/** The state of a rider's authorization to ride one motorcycle. */
export const RegistrationStatusSchema = z.enum(["PENDING", "APPROVED", "REJECTED", "REVOKED"]);
export type RegistrationStatus = z.infer<typeof RegistrationStatusSchema>;

/** The rider's relation to the motorcycle: first registrant, or a sibling sharing it. */
export const RiderRoleSchema = z.enum(["PRIMARY", "ADDITIONAL"]);
export type RiderRole = z.infer<typeof RiderRoleSchema>;

// ---------------------------------------------------------------------------
// Members
// ---------------------------------------------------------------------------

/** A member's profile (the Figma "Student information" step). */
export const MemberProfileSchema = z.object({
  userId: UuidSchema,
  phone: PhoneSchema,
  fullName: z.string(),
  institution: z.string(),
  studentId: z.string().nullable(),
  phoneVerified: z.boolean(),
  hasPhoto: z.boolean(),
  createdAt: IsoDateTimeSchema,
});
export type MemberProfile = z.infer<typeof MemberProfileSchema>;

/** One rider–motorcycle authorization — what the member sees about a registration. */
export const MemberRegistrationSchema = z.object({
  id: UuidSchema,
  role: RiderRoleSchema,
  status: RegistrationStatusSchema,
  motorcycle: MotorcycleSchema,
  /** Set when a guard rejected the request. */
  rejectionReason: z.string().nullable(),
  reviewedAt: IsoDateTimeSchema.nullable(),
  createdAt: IsoDateTimeSchema,
});
export type MemberRegistration = z.infer<typeof MemberRegistrationSchema>;

/**
 * What the member registers with: **either** a new motorcycle, **or** the
 * plate of a motorcycle another member already registered (a sibling sharing
 * it). Exactly one of the two must be sent.
 */
const motorcycleChoiceShape = {
  motorcycle: MotorcycleInputSchema.optional(),
  sharePlateId: PlateIdSchema.optional(),
  /** The shared motorcycle's province; Phnom Penh when left out. */
  sharePlateProvince: OptionalProvinceSchema,
};

const exactlyOneMotorcycleChoice = (value: { motorcycle?: unknown; sharePlateId?: unknown }) =>
  (value.motorcycle === undefined) !== (value.sharePlateId === undefined);

const motorcycleChoiceMessage = {
  message: "Send either `motorcycle` (a new motorcycle) or `sharePlateId` (share one), not both",
  path: ["motorcycle"],
};

/**
 * `POST /members/register` — the Figma onboarding in one request.
 *
 * There is no password and no PIN (ADR-014 §1): the response signs the
 * browser in, and the browser stays signed in.
 */
export const RegisterMemberRequestSchema = z
  .object({
    phone: PhoneSchema,
    fullName: riderText(120),
    institution: riderText(160),
    studentId: riderText(40).optional(),
    ...motorcycleChoiceShape,
  })
  .refine(exactlyOneMotorcycleChoice, motorcycleChoiceMessage);
export type RegisterMemberRequest = z.infer<typeof RegisterMemberRequestSchema>;

/** The response of a registration: the session tokens, the profile, and the registration QR. */
export const RegisterMemberResponseSchema = z.object({
  auth: LoginResponseSchema,
  member: MemberProfileSchema,
  registration: MemberRegistrationSchema,
  /** The one-time registration QR the guard scans. Shown once. */
  registrationQr: IssuedQrSchema,
});
export type RegisterMemberResponse = z.infer<typeof RegisterMemberResponseSchema>;

/** `PATCH /members/me`. Only the fields present are changed. */
export const UpdateMemberRequestSchema = z
  .object({
    fullName: riderText(120),
    institution: riderText(160),
    studentId: riderText(40).nullable(),
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0, "Send at least one field");
export type UpdateMemberRequest = z.infer<typeof UpdateMemberRequestSchema>;

/** The member's home screen: profile, registrations, and the open session if any. */
export const MemberDashboardSchema = z.object({
  member: MemberProfileSchema,
  registrations: z.array(MemberRegistrationSchema),
  activeSession: ParkingSessionSchema.nullable(),
});
export type MemberDashboard = z.infer<typeof MemberDashboardSchema>;

/** `POST /members/me/motorcycles` — register another motorcycle, or share one. */
export const AddMotorcycleRequestSchema = z
  .object(motorcycleChoiceShape)
  .refine(exactlyOneMotorcycleChoice, motorcycleChoiceMessage);
export type AddMotorcycleRequest = z.infer<typeof AddMotorcycleRequestSchema>;

/** A new registration together with its one-time QR. */
export const RegistrationWithQrSchema = z.object({
  registration: MemberRegistrationSchema,
  registrationQr: IssuedQrSchema,
});
export type RegistrationWithQr = z.infer<typeof RegistrationWithQrSchema>;

// ---------------------------------------------------------------------------
// SmartPass
// ---------------------------------------------------------------------------

/**
 * A member's SmartPass for one approved motorcycle.
 *
 * The QR stays the same until the member taps "Change QR" (ADR-014 §3). The
 * payload is `SP1.<authorizationId>.<version>.<mac>`, recomputed by the
 * server — it is never stored, so it can be shown as often as needed.
 */
export const SmartPassSchema = z.object({
  registrationId: UuidSchema,
  motorcycle: MotorcycleSchema,
  qrPayload: z.string().regex(/^SP1\.[0-9a-f-]{36}\.\d+\.[A-Za-z0-9_-]+$/),
  issuedAt: IsoDateTimeSchema,
  /**
   * `false` until a guard approves the motorcycle. The same QR works from the
   * first day: its first scan at the gate is the guard's check.
   */
  approved: z.boolean(),
});
export type SmartPass = z.infer<typeof SmartPassSchema>;

// ---------------------------------------------------------------------------
// New phone ("Sign in on this phone")
// ---------------------------------------------------------------------------

/**
 * `POST /members/device-link` — start signing in on a new phone.
 *
 * The response has the same shape whether the phone number is registered or
 * not, so the route cannot be used to find out who is a member.
 */
export const StartDeviceLinkRequestSchema = z.object({ phone: PhoneSchema });
export type StartDeviceLinkRequest = z.infer<typeof StartDeviceLinkRequestSchema>;

/** The device QR the guard scans, and the secret the browser polls with. */
export const StartDeviceLinkResponseSchema = z.object({
  /** The QR shown on the new phone. Shown once. */
  deviceQr: IssuedQrSchema,
  /** Kept by this browser only; used to collect the session once approved. */
  pollToken: OpaqueTokenSchema,
});
export type StartDeviceLinkResponse = z.infer<typeof StartDeviceLinkResponseSchema>;

/** `POST /members/device-link/poll`. */
export const PollDeviceLinkRequestSchema = z.object({ pollToken: OpaqueTokenSchema });
export type PollDeviceLinkRequest = z.infer<typeof PollDeviceLinkRequestSchema>;

/** The state of a device link. `auth` is returned once, when it is approved. */
export const PollDeviceLinkResponseSchema = z.object({
  status: z.enum(["PENDING", "APPROVED", "EXPIRED"]),
  auth: LoginResponseSchema.nullable(),
});
export type PollDeviceLinkResponse = z.infer<typeof PollDeviceLinkResponseSchema>;

/** What the guard sees after scanning a device QR. */
export const DeviceLinkPreviewSchema = z.object({
  deviceLinkId: UuidSchema,
  member: MemberProfileSchema,
  /** A registration of this member whose rider photo the tablet can show, or `null`. */
  photoRegistrationId: UuidSchema.nullable(),
  motorcycles: z.array(MotorcycleSchema),
  expiresAt: IsoDateTimeSchema,
});
export type DeviceLinkPreview = z.infer<typeof DeviceLinkPreviewSchema>;

/** `POST /guard/device-links/scan`. */
export const ScanDeviceLinkRequestSchema = z.object({
  siteId: UuidSchema,
  qrToken: OpaqueTokenSchema,
});
export type ScanDeviceLinkRequest = z.infer<typeof ScanDeviceLinkRequestSchema>;

/** `POST /guard/device-links/{deviceLinkId}/approve`. */
export const ApproveDeviceLinkRequestSchema = z.object({
  siteId: UuidSchema,
  /** Sign the member out everywhere else (a lost or stolen phone). */
  revokeOtherSessions: z.boolean().default(false),
});
export type ApproveDeviceLinkRequest = z.infer<typeof ApproveDeviceLinkRequestSchema>;

// ---------------------------------------------------------------------------
// Registration review (guard)
// ---------------------------------------------------------------------------

/** One row of the guard's "Registration Requests" list. */
export const RegistrationRequestSchema = z.object({
  id: UuidSchema,
  role: RiderRoleSchema,
  status: RegistrationStatusSchema,
  member: MemberProfileSchema,
  motorcycle: MotorcycleSchema,
  submittedAt: IsoDateTimeSchema,
});
export type RegistrationRequest = z.infer<typeof RegistrationRequestSchema>;

/** `GET /registrations` — the site comes from the query, for the site lock. */
export const ListRegistrationsQuerySchema = z.object({
  siteId: UuidSchema,
  status: RegistrationStatusSchema.default("PENDING"),
  search: z.string().trim().min(1).max(60).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().trim().min(1).optional(),
});
export type ListRegistrationsQuery = z.infer<typeof ListRegistrationsQuerySchema>;

/** `GET /registrations/{registrationId}` — the site comes from the query. */
export const SiteQuerySchema = z.object({ siteId: UuidSchema });
export type SiteQuery = z.infer<typeof SiteQuerySchema>;

/** `POST /registrations/scan` — the guard scans a registration QR. */
export const ScanRegistrationRequestSchema = z.object({
  siteId: UuidSchema,
  /** A registration QR, or the member's SmartPass (one QR from the first day). */
  qrToken: z.union([
    OpaqueTokenSchema,
    z.string().regex(/^SP1\.[0-9a-f-]{36}\.\d+\.[A-Za-z0-9_-]+$/),
  ]),
});
export type ScanRegistrationRequest = z.infer<typeof ScanRegistrationRequestSchema>;

/** `POST /registrations/{registrationId}/approve` — every checklist item must be ticked. */
export const ApproveRegistrationRequestSchema = z.object({
  siteId: UuidSchema,
  checklist: z.object({
    riderMatchesPhoto: z.literal(true),
    motorcycleMatchesPhoto: z.literal(true),
    plateMatches: z.literal(true),
  }),
  note: z.string().trim().max(500).optional(),
});
export type ApproveRegistrationRequest = z.infer<typeof ApproveRegistrationRequestSchema>;

/** `POST /registrations/{registrationId}/reject` — a reason is mandatory. */
export const RejectRegistrationRequestSchema = z.object({
  siteId: UuidSchema,
  reason: reasonSchema,
});
export type RejectRegistrationRequest = z.infer<typeof RejectRegistrationRequestSchema>;

// ---------------------------------------------------------------------------
// The gate (guard): entry and exit scans
// ---------------------------------------------------------------------------

/** `POST /gate/entry/scan` and `POST /gate/exit/scan` — whatever QR the guard scanned. */
export const GateScanRequestSchema = z.object({
  siteId: UuidSchema,
  qrPayload: z.string().trim().min(1).max(200),
});
export type GateScanRequest = z.infer<typeof GateScanRequestSchema>;

/**
 * The rider shown to the guard: a member's name, or "Guest". For a member,
 * `registrationId` lets the tablet show their photo
 * (`GET /registrations/{registrationId}/photos/rider`), so the guard can
 * compare the face with the person at the gate.
 */
export const GateRiderSchema = z.object({
  kind: z.enum(["MEMBER", "GUEST"]),
  fullName: z.string().nullable(),
  hasPhoto: z.boolean(),
  registrationId: UuidSchema.nullable(),
});
export type GateRider = z.infer<typeof GateRiderSchema>;

/**
 * The entry scan result.
 *
 * - A **SmartPass** opens the session straight away (`ACTIVE`); the guard only
 *   compares the motorcycle with what is shown.
 * - A **guest entry QR** returns the pending session; the guard compares the
 *   plate and confirms with `POST /gate/entry/guest/{sessionId}/confirm`.
 */
export const EntryScanResultSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("SMARTPASS"),
    session: ParkingSessionSchema,
    rider: GateRiderSchema,
    motorcycle: MotorcycleSchema,
  }),
  z.object({
    kind: z.literal("GUEST"),
    session: ParkingSessionSchema,
    rider: GateRiderSchema,
  }),
]);
export type EntryScanResult = z.infer<typeof EntryScanResultSchema>;

/** `POST /gate/entry/guest/{sessionId}/confirm` — the guard checked the plate. */
export const ConfirmGuestEntryRequestSchema = z.object({
  plateMatches: z.literal(true),
});
export type ConfirmGuestEntryRequest = z.infer<typeof ConfirmGuestEntryRequestSchema>;

/**
 * The exit scan result: everything the guard checks before approving.
 *
 * At the exit the guard scans the **same QR the rider used at the entry**: a
 * member's SmartPass, or a guest's QR (it lasts from check-in to check-out).
 * A short-lived exit pass from an older phone page is still accepted. When the
 * fee is settled, the server records the exit pass itself and returns its id,
 * which the approval names.
 */
export const ExitScanResultSchema = z.object({
  session: ParkingSessionSchema,
  rider: GateRiderSchema,
  motorcycle: MotorcycleSchema.nullable(),
  durationMinutes: z.number().int().nonnegative(),
  fee: z.object({ amountMinor: AmountMinorSchema, currency: CurrencyCodeSchema }),
  paymentStatus: PaymentStatusSchema,
  exitPassId: UuidSchema,
});
export type ExitScanResult = z.infer<typeof ExitScanResultSchema>;

/** `POST /gate/exit/{sessionId}/approve` — the pass the guard scanned. */
export const ApproveExitRequestSchema = z.object({
  exitPassId: UuidSchema,
  note: z.string().trim().max(500).optional(),
});
export type ApproveExitRequest = z.infer<typeof ApproveExitRequestSchema>;

/** `GET /gate/today` — the site comes from the query, for the site lock. */
export const GateTodayQuerySchema = z.object({ siteId: UuidSchema });
export type GateTodayQuery = z.infer<typeof GateTodayQuerySchema>;

/** One line of the guard dashboard's "Recent activities". */
export const GateActivitySchema = z.object({
  kind: z.enum(["ENTRY", "EXIT"]),
  at: IsoDateTimeSchema,
  plateIdOriginal: PlateIdSchema,
  /** The plate's province code, e.g. `PP` (Phnom Penh). */
  plateProvince: z.string(),
  entryMethod: SessionEntryMethodSchema,
  /** A member's name; `null` for a guest or a manual entry. */
  riderName: z.string().nullable(),
});
export type GateActivity = z.infer<typeof GateActivitySchema>;

/**
 * The guard dashboard (the Figma "Dashboard" cards): today at one site, in
 * the site's own time zone.
 */
export const GateTodaySchema = z.object({
  siteId: UuidSchema,
  /** The site's calendar day, `YYYY-MM-DD`. */
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  /** Sessions that entered today (checked in by a guard, or a SmartPass). */
  entries: z.number().int().nonnegative(),
  /** Sessions completed at the exit today. */
  exits: z.number().int().nonnegative(),
  /** Motorcycles inside right now (`ACTIVE` or `EXIT_PENDING`), whenever they entered. */
  parked: z.number().int().nonnegative(),
  /** Guests with a live entry QR who wait at the gate (an expired QR is not counted). */
  waitingGuests: z.number().int().nonnegative(),
  /** Member registrations waiting for a guard, all sites (a member may come to any gate). */
  pendingRegistrations: z.number().int().nonnegative(),
  /** The latest entries and exits today, newest first (at most 8). */
  recent: z.array(GateActivitySchema),
});
export type GateToday = z.infer<typeof GateTodaySchema>;

/**
 * The guard's lists behind the dashboard numbers:
 *
 * - `inside` — every motorcycle inside right now, oldest first;
 * - `waiting` — guests who made an entry QR in the last 24 hours and have not
 *   been checked in, newest first (an expired QR is shown as such).
 *
 * Only the plate and whether it is a member or a guest — no names.
 */
export const GateListViewSchema = z.enum(["inside", "waiting"]);
export type GateListView = z.infer<typeof GateListViewSchema>;

export const GateListQuerySchema = z.object({
  siteId: UuidSchema,
  view: GateListViewSchema.default("inside"),
});
export type GateListQuery = z.infer<typeof GateListQuerySchema>;

export const GateListItemSchema = z.object({
  sessionId: UuidSchema,
  plateIdOriginal: PlateIdSchema,
  /** The plate's province code, e.g. `PP` (Phnom Penh). */
  plateProvince: z.string(),
  /** `OTHER`: a plate a guard typed at the entry. */
  kind: z.enum(["MEMBER", "GUEST", "OTHER"]),
  /** `inside`: the entry time. `waiting`: when the guest made the QR. */
  at: IsoDateTimeSchema,
  /** `inside`: the fee is settled. Always `false` for `waiting`. */
  paid: z.boolean(),
  /** `waiting`: the entry QR can still be scanned. Always `false` for `inside`. */
  qrLive: z.boolean(),
});
export type GateListItem = z.infer<typeof GateListItemSchema>;

export const GateListSchema = z.object({
  view: GateListViewSchema,
  data: z.array(GateListItemSchema),
});
export type GateList = z.infer<typeof GateListSchema>;

// ---------------------------------------------------------------------------
// Guests
// ---------------------------------------------------------------------------

/** `POST /guest/entries` — the guest types their plate on the poster page. */
export const CreateGuestEntryRequestSchema = z.object({
  siteCode: SlugSchema,
  plateId: PlateIdSchema,
  /** The plate's province; Phnom Penh when left out. */
  plateProvince: OptionalProvinceSchema,
});
export type CreateGuestEntryRequest = z.infer<typeof CreateGuestEntryRequestSchema>;

/** The guest's view of their parking. */
export const GuestSessionSchema = z.object({
  sessionId: UuidSchema,
  siteName: z.string(),
  plateIdOriginal: PlateIdSchema,
  /** The plate's province code, e.g. `PP` (Phnom Penh). */
  plateProvince: z.string(),
  status: SessionStatusSchema,
  entryAt: IsoDateTimeSchema.nullable(),
  feeSoFar: z.object({ amountMinor: AmountMinorSchema, currency: CurrencyCodeSchema }).nullable(),
  paymentStatus: PaymentStatusSchema.nullable(),
  recoveryCode: z.string(),
});
export type GuestSession = z.infer<typeof GuestSessionSchema>;

/**
 * The response of a guest entry: the entry QR, the guest credential and the
 * recovery code. The credential is a secret the browser keeps; the recovery
 * code (`XXXX-XXXX`) is for reading aloud and never authorizes anything alone.
 */
export const CreateGuestEntryResponseSchema = z.object({
  session: GuestSessionSchema,
  entryQr: IssuedQrSchema,
  guestCredential: OpaqueTokenSchema,
});
export type CreateGuestEntryResponse = z.infer<typeof CreateGuestEntryResponseSchema>;

/** Every guest action after entry presents the credential in the body. */
export const GuestCredentialRequestSchema = z.object({ credential: OpaqueTokenSchema });
export type GuestCredentialRequest = z.infer<typeof GuestCredentialRequestSchema>;

/** `POST /guest/recover` — the plate and the recovery code issue a new credential. */
export const RecoverGuestRequestSchema = z.object({
  siteCode: SlugSchema,
  plateId: PlateIdSchema,
  /** The plate's province; Phnom Penh when left out. */
  plateProvince: OptionalProvinceSchema,
  recoveryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/, "Expected a code like 7K3M-9QX4"),
});
export type RecoverGuestRequest = z.infer<typeof RecoverGuestRequestSchema>;

/**
 * A new credential after a recovery; the old one stops working. The guest's
 * QR is replaced too: the new phone gets `entryQr`, and the old phone's QR is
 * refused at the gate.
 */
export const RecoverGuestResponseSchema = z.object({
  session: GuestSessionSchema,
  guestCredential: OpaqueTokenSchema,
  entryQr: IssuedQrSchema,
});
export type RecoverGuestResponse = z.infer<typeof RecoverGuestResponseSchema>;

// ---------------------------------------------------------------------------
// Fee, KHQR payment and the exit pass (members and guests)
// ---------------------------------------------------------------------------

/** The fee right now, from the session's frozen pricing policy. */
export const FeeQuoteSchema = z.object({
  sessionId: UuidSchema,
  amountMinor: AmountMinorSchema,
  currency: CurrencyCodeSchema,
  durationMinutes: z.number().int().nonnegative(),
  pricingPolicyVersion: z.number().int().positive().nullable(),
  quotedAt: IsoDateTimeSchema,
});
export type FeeQuote = z.infer<typeof FeeQuoteSchema>;

/**
 * A KHQR payment intent. The page renders `khqrString` as a QR the rider
 * scans with their banking app (the test bank in the MVP).
 */
export const KhqrIntentSchema = z.object({
  paymentId: UuidSchema,
  provider: z.string(),
  khqrString: z.string(),
  amountMinor: AmountMinorSchema,
  currency: CurrencyCodeSchema,
  expiresAt: IsoDateTimeSchema,
});
export type KhqrIntent = z.infer<typeof KhqrIntentSchema>;

/** The state of a payment, polled by the "Confirming payment" page. */
export const PaymentStatusResponseSchema = z.object({
  paymentId: UuidSchema,
  status: PaymentStatusSchema,
  amountMinor: AmountMinorSchema,
  currency: CurrencyCodeSchema,
  paidAt: IsoDateTimeSchema.nullable(),
});
export type PaymentStatusResponse = z.infer<typeof PaymentStatusResponseSchema>;

/** `POST /guest/payment-status`. */
export const GuestPaymentStatusRequestSchema = z.object({
  credential: OpaqueTokenSchema,
  paymentId: UuidSchema,
});
export type GuestPaymentStatusRequest = z.infer<typeof GuestPaymentStatusRequestSchema>;

// ---------------------------------------------------------------------------
// Pay by plate (the "Pay here" poster on the wall)
// ---------------------------------------------------------------------------

/**
 * A rider scans the "Pay here" poster at a site and types their plate. Only a
 * motorcycle **parked at that site right now** is found. Paying only settles
 * the fee: leaving still needs the rider's own QR and the guard's check.
 */
export const PlatePaymentLookupSchema = z.object({
  siteCode: SlugSchema,
  plateId: PlateIdSchema,
  /** The plate's province; Phnom Penh when left out. */
  plateProvince: OptionalProvinceSchema,
});
export type PlatePaymentLookup = z.infer<typeof PlatePaymentLookupSchema>;

/** What the wall page shows for a plate: no name, no phone, nothing private. */
export const PlateParkingSchema = z.object({
  siteName: z.string(),
  plateIdOriginal: PlateIdSchema,
  /** The plate's province code, e.g. `PP` (Phnom Penh). */
  plateProvince: z.string(),
  entryAt: IsoDateTimeSchema.nullable(),
  durationMinutes: z.number().int().nonnegative(),
  fee: z.object({ amountMinor: AmountMinorSchema, currency: CurrencyCodeSchema }),
  paid: z.boolean(),
});
export type PlateParking = z.infer<typeof PlateParkingSchema>;

/** `POST /pay-by-plate/status` — the payment started from the wall. */
export const PlatePaymentStatusRequestSchema = PlatePaymentLookupSchema.extend({
  paymentId: UuidSchema,
});
export type PlatePaymentStatusRequest = z.infer<typeof PlatePaymentStatusRequestSchema>;

/**
 * The exit pass: issued only after the payment is `PAID`. Asking again
 * issues a new pass and the previous one stops working.
 */
export const ExitPassSchema = z.object({
  sessionId: UuidSchema,
  pass: IssuedQrSchema,
});
export type ExitPass = z.infer<typeof ExitPassSchema>;

/** `POST /payments/test-bank/{paymentId}/confirm` — the test bank's callback. */
export const TestBankConfirmRequestSchema = z.object({
  result: z.enum(["PAID", "FAILED"]),
});
export type TestBankConfirmRequest = z.infer<typeof TestBankConfirmRequestSchema>;

// ---------------------------------------------------------------------------
// Public site information (the poster and wall QR landing pages)
// ---------------------------------------------------------------------------

/** What anybody may know about a site: its name and its price. */
export const PublicSiteSchema = z.object({
  code: SlugSchema,
  name: z.string(),
  currency: CurrencyCodeSchema,
  priceSummary: z.string(),
  status: z.enum(["active", "deactivated"]),
});
export type PublicSite = z.infer<typeof PublicSiteSchema>;
