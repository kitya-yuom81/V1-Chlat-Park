"use server";

import type {
  CreateGuestEntryResponse,
  ExitPass,
  FeeQuote,
  GuestSession,
  KhqrIntent,
  LoginResponse,
  PaymentStatusResponse,
  PlateParking,
  PollDeviceLinkResponse,
  RecoverGuestResponse,
  RegisterMemberResponse,
  RegistrationWithQr,
  SmartPass,
  StartDeviceLinkResponse,
} from "@chlat/contracts";
import { DEFAULT_PROVINCE, PROVINCES } from "@chlat/contracts";
import type { Route } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { apiFetch, ApiError } from "@/lib/api/client";
import {
  ACCESS_COOKIE,
  cookieOptions,
  REFRESH_COOKIE,
  REFRESH_MAX_AGE_SECONDS,
} from "@/lib/auth/cookie-options";
import { isUuid } from "@/lib/validation/uuid";

import { SIGNED_OUT, tidyPlate, tidyRecoveryCode, toE164, type RiderActionResult } from "./codes";
import { GUEST_COOKIE, GUEST_QR_COOKIE, SITE_COOKIE } from "./server";

/** A province code the API knows, or Phnom Penh. */
function province(code: string | null | undefined): string {
  return PROVINCES.some((p) => p.code === code) ? (code as string) : DEFAULT_PROVINCE;
}

/**
 * The rider pages' actions. Each runs on the server: a member's access token
 * and a guest's credential stay in HttpOnly cookies and are added here. The
 * API decides everything (whether a plate is free, what the fee is, whether
 * the exit pass may be issued); these actions carry the rider's request to it
 * and bring the answer back.
 */

type Result<T> = RiderActionResult<T>;

/** How long the guest cookies live: long enough for a full day parked. */
const GUEST_MAX_AGE_SECONDS = 2 * 24 * 60 * 60;

async function call<T>(
  path: string,
  init: { method?: "GET" | "POST" | "PATCH"; body?: unknown; member?: boolean } = {},
): Promise<Result<T>> {
  let token: string | undefined;
  if (init.member) {
    token = (await cookies()).get(ACCESS_COOKIE)?.value;
    if (!token) return { ok: false, code: SIGNED_OUT, message: "Signed out." };
  }
  try {
    const data = await apiFetch<T>({
      path,
      method: init.method ?? "POST",
      body: init.body,
      token,
      cache: "no-store",
    });
    return { ok: true, data, serverTime: Date.now() };
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        ok: false,
        code: init.member && error.isUnauthorized ? SIGNED_OUT : error.code,
        message: error.message,
      };
    }
    return { ok: false, code: "SERVICE_UNAVAILABLE", message: "The API could not be reached." };
  }
}

function refuse<T>(code: string): Result<T> {
  return { ok: false, code, message: code };
}

/** Keep a member's tokens in this site's HttpOnly cookies. */
async function keepMemberTokens(
  auth: Pick<LoginResponse, "accessToken" | "refreshToken" | "expiresIn">,
) {
  const jar = await cookies();
  jar.set(ACCESS_COOKIE, auth.accessToken, cookieOptions(auth.expiresIn));
  jar.set(REFRESH_COOKIE, auth.refreshToken, cookieOptions(REFRESH_MAX_AGE_SECONDS));
}

async function guestCredentialOrNull(): Promise<string | null> {
  return (await cookies()).get(GUEST_COOKIE)?.value ?? null;
}

// ---------------------------------------------------------------------------
// Becoming a member
// ---------------------------------------------------------------------------

export interface RegisterInput {
  phone: string;
  fullName: string;
  institution: string;
  studentId: string;
  /** A new motorcycle, or the plate of one a family member registered. */
  motorcycle: {
    plateId: string;
    plateProvince?: string;
    brand: string;
    model: string;
    colour: string;
  } | null;
  sharePlateId: string | null;
  sharePlateProvince?: string;
}

/**
 * `POST /members/register`. On success the browser is signed in (the API
 * returns the member's tokens) and goes to the new registration's page,
 * which asks for the two photos and shows the registration QR. Only a
 * refusal comes back to the form.
 */
export async function registerAction(input: RegisterInput, locale: string): Promise<Result<never>> {
  const phone = toE164(input.phone);
  if (!phone) return refuse("VALIDATION_FAILED");
  const body = {
    phone,
    fullName: input.fullName.trim(),
    institution: input.institution.trim(),
    ...(input.studentId.trim() ? { studentId: input.studentId.trim() } : {}),
    ...(input.sharePlateId
      ? {
          sharePlateId: tidyPlate(input.sharePlateId),
          sharePlateProvince: province(input.sharePlateProvince),
        }
      : {
          motorcycle: {
            plateId: tidyPlate(input.motorcycle?.plateId ?? ""),
            plateProvince: province(input.motorcycle?.plateProvince),
            brand: (input.motorcycle?.brand ?? "").trim(),
            model: (input.motorcycle?.model ?? "").trim(),
            colour: (input.motorcycle?.colour ?? "").trim(),
          },
        }),
  };
  const result = await call<RegisterMemberResponse>("/members/register", { body });
  if (!result.ok) return result;
  await keepMemberTokens(result.data.auth);
  const lang = locale === "km" ? "km" : "en";
  redirect(`/${lang}/me/registration/${result.data.registration.id}?new=1` as Route);
}

/** `POST /members/device-link` — show a QR on this phone for a guard to approve. */
export async function startDeviceLinkAction(
  typedPhone: string,
): Promise<Result<StartDeviceLinkResponse>> {
  const phone = toE164(typedPhone);
  if (!phone) return refuse("VALIDATION_FAILED");
  return call<StartDeviceLinkResponse>("/members/device-link", { body: { phone } });
}

/**
 * `POST /members/device-link/poll` — once a guard approved, keep the tokens.
 * Returns only the status; the tokens never go to the browser's JavaScript.
 */
export async function pollDeviceLinkAction(
  pollToken: string,
): Promise<Result<{ status: PollDeviceLinkResponse["status"] }>> {
  if (!/^[A-Za-z0-9_-]{43}$/.test(pollToken)) return refuse("VALIDATION_FAILED");
  const result = await call<PollDeviceLinkResponse>("/members/device-link/poll", {
    body: { pollToken },
  });
  if (!result.ok) return result;
  if (result.data.status === "APPROVED" && result.data.auth) {
    await keepMemberTokens(result.data.auth);
  }
  return { ok: true, data: { status: result.data.status } };
}

/** `POST /members/me/registrations/{id}/qr` — a fresh registration QR. */
export async function renewRegistrationQrAction(
  registrationId: string,
): Promise<Result<RegistrationWithQr>> {
  if (!isUuid(registrationId)) return refuse("REGISTRATION_NOT_FOUND");
  return call<RegistrationWithQr>(`/members/me/registrations/${registrationId}/qr`, {
    body: {},
    member: true,
  });
}

/** `POST /members/me/motorcycles` — another motorcycle, new or shared. */
export async function addMotorcycleAction(input: {
  motorcycle: RegisterInput["motorcycle"];
  sharePlateId: string | null;
  sharePlateProvince?: string;
}): Promise<Result<RegistrationWithQr>> {
  const body = input.sharePlateId
    ? {
        sharePlateId: tidyPlate(input.sharePlateId),
        sharePlateProvince: province(input.sharePlateProvince),
      }
    : {
        motorcycle: {
          plateId: tidyPlate(input.motorcycle?.plateId ?? ""),
          plateProvince: province(input.motorcycle?.plateProvince),
          brand: (input.motorcycle?.brand ?? "").trim(),
          model: (input.motorcycle?.model ?? "").trim(),
          colour: (input.motorcycle?.colour ?? "").trim(),
        },
      };
  return call<RegistrationWithQr>("/members/me/motorcycles", { body, member: true });
}

/** `POST /members/me/smartpass/{id}/change` — every older SmartPass stops working. */
export async function changeSmartPassAction(registrationId: string): Promise<Result<SmartPass>> {
  if (!isUuid(registrationId)) return refuse("REGISTRATION_NOT_FOUND");
  return call<SmartPass>(`/members/me/smartpass/${registrationId}/change`, {
    body: {},
    member: true,
  });
}

/** Sign the member out on this browser (the API ends the session too). */
export async function memberSignOutAction(form: FormData): Promise<void> {
  const locale = form.get("locale") === "km" ? "km" : "en";
  const jar = await cookies();
  const accessToken = jar.get(ACCESS_COOKIE)?.value;
  const refreshToken = jar.get(REFRESH_COOKIE)?.value;
  if (accessToken) {
    await apiFetch({
      path: "/auth/logout",
      method: "POST",
      token: accessToken,
      body: refreshToken ? { refreshToken } : {},
      cache: "no-store",
    }).catch(() => undefined);
  }
  jar.delete(ACCESS_COOKIE);
  jar.delete(REFRESH_COOKIE);
  redirect(`/${locale}/signin` as Route);
}

// ---------------------------------------------------------------------------
// Paying and leaving — members
// ---------------------------------------------------------------------------

export async function memberFeeAction(sessionId: string): Promise<Result<FeeQuote>> {
  if (!isUuid(sessionId)) return refuse("PARK_SESSION_NOT_FOUND");
  return call<FeeQuote>(`/members/me/sessions/${sessionId}/fee`, { method: "GET", member: true });
}

export async function memberPayAction(sessionId: string): Promise<Result<KhqrIntent>> {
  if (!isUuid(sessionId)) return refuse("PARK_SESSION_NOT_FOUND");
  return call<KhqrIntent>(`/members/me/sessions/${sessionId}/pay`, { body: {}, member: true });
}

export async function memberPaymentStatusAction(
  paymentId: string,
): Promise<Result<PaymentStatusResponse>> {
  if (!isUuid(paymentId)) return refuse("PAYMENT_NOT_FOUND");
  return call<PaymentStatusResponse>(`/members/me/payments/${paymentId}`, {
    method: "GET",
    member: true,
  });
}

export async function memberExitPassAction(sessionId: string): Promise<Result<ExitPass>> {
  if (!isUuid(sessionId)) return refuse("PARK_SESSION_NOT_FOUND");
  return call<ExitPass>(`/members/me/sessions/${sessionId}/exit-pass`, { body: {}, member: true });
}

/** Has the guard let the motorcycle out yet? (The exit-pass page asks this.) */
export async function memberSessionStatusAction(
  sessionId: string,
): Promise<Result<{ status: string }>> {
  if (!isUuid(sessionId)) return refuse("PARK_SESSION_NOT_FOUND");
  const result = await call<{ status: string }>(`/members/me/sessions/${sessionId}`, {
    method: "GET",
    member: true,
  });
  return result.ok ? { ok: true, data: { status: result.data.status } } : result;
}

// ---------------------------------------------------------------------------
// Guests
// ---------------------------------------------------------------------------

/**
 * `POST /guest/entries` — the guest typed their plate under a site's poster.
 * The credential and the entry QR go into this browser's HttpOnly cookies;
 * the page shows the QR from there.
 */
export async function guestEntryAction(
  siteCode: string,
  plate: string,
  plateProvince: string = DEFAULT_PROVINCE,
): Promise<Result<{ sessionId: string }>> {
  const plateId = tidyPlate(plate);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(siteCode) || plateId.length < 2) {
    return refuse("VALIDATION_FAILED");
  }
  const result = await call<CreateGuestEntryResponse>("/guest/entries", {
    body: { siteCode, plateId, plateProvince: province(plateProvince) },
  });
  if (!result.ok) return result;
  const jar = await cookies();
  jar.set(GUEST_COOKIE, result.data.guestCredential, cookieOptions(GUEST_MAX_AGE_SECONDS));
  jar.set(
    GUEST_QR_COOKIE,
    JSON.stringify(result.data.entryQr),
    cookieOptions(GUEST_MAX_AGE_SECONDS),
  );
  jar.set(SITE_COOKIE, siteCode, cookieOptions(GUEST_MAX_AGE_SECONDS));
  return { ok: true, data: { sessionId: result.data.session.sessionId } };
}

/** `POST /guest/entries/qr` — a fresh entry QR (the old one stops working). */
export async function guestRenewQrAction(): Promise<Result<null>> {
  const credential = await guestCredentialOrNull();
  if (!credential) return refuse("GUEST_CREDENTIAL_INVALID");
  const result = await call<{ entryQr: { token: string; expiresAt: string } }>(
    "/guest/entries/qr",
    { body: { credential } },
  );
  if (!result.ok) return result;
  (await cookies()).set(
    GUEST_QR_COOKIE,
    JSON.stringify(result.data.entryQr),
    cookieOptions(GUEST_MAX_AGE_SECONDS),
  );
  return { ok: true, data: null };
}

/** `POST /guest/recover` — plate + recovery code → a new credential here. */
export async function guestRecoverAction(
  siteCode: string,
  plate: string,
  recoveryCode: string,
  plateProvince: string = DEFAULT_PROVINCE,
): Promise<Result<GuestSession>> {
  const plateId = tidyPlate(plate);
  const code = tidyRecoveryCode(recoveryCode);
  if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(siteCode) ||
    plateId.length < 2 ||
    !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)
  ) {
    return refuse("GUEST_CREDENTIAL_INVALID");
  }
  const result = await call<RecoverGuestResponse>("/guest/recover", {
    body: { siteCode, plateId, plateProvince: province(plateProvince), recoveryCode: code },
  });
  if (!result.ok) return result;
  const jar = await cookies();
  jar.set(GUEST_COOKIE, result.data.guestCredential, cookieOptions(GUEST_MAX_AGE_SECONDS));
  // The guest's QR moved to this phone too: the old phone's QR no longer works.
  jar.set(
    GUEST_QR_COOKIE,
    JSON.stringify(result.data.entryQr),
    cookieOptions(GUEST_MAX_AGE_SECONDS),
  );
  jar.set(SITE_COOKIE, siteCode, cookieOptions(GUEST_MAX_AGE_SECONDS));
  return { ok: true, data: result.data.session };
}

async function guestCall<T>(path: string, extra: Record<string, unknown> = {}): Promise<Result<T>> {
  const credential = await guestCredentialOrNull();
  if (!credential) return refuse("GUEST_CREDENTIAL_INVALID");
  return call<T>(path, { body: { credential, ...extra } });
}

export async function guestFeeAction(): Promise<Result<FeeQuote>> {
  return guestCall<FeeQuote>("/guest/fee");
}

export async function guestPayAction(): Promise<Result<KhqrIntent>> {
  return guestCall<KhqrIntent>("/guest/pay");
}

export async function guestPaymentStatusAction(
  paymentId: string,
): Promise<Result<PaymentStatusResponse>> {
  if (!isUuid(paymentId)) return refuse("PAYMENT_NOT_FOUND");
  return guestCall<PaymentStatusResponse>("/guest/payment-status", { paymentId });
}

export async function guestExitPassAction(): Promise<Result<ExitPass>> {
  return guestCall<ExitPass>("/guest/exit-pass");
}

export async function guestSessionStatusAction(): Promise<Result<{ status: string }>> {
  const result = await guestCall<GuestSession>("/guest/session");
  return result.ok ? { ok: true, data: { status: result.data.status } } : result;
}

/** Forget the guest on this browser (after the parking is completed). */
export async function forgetGuestAction(form: FormData): Promise<void> {
  const locale = form.get("locale") === "km" ? "km" : "en";
  const jar = await cookies();
  jar.delete(GUEST_COOKIE);
  jar.delete(GUEST_QR_COOKIE);
  const site = jar.get(SITE_COOKIE)?.value;
  redirect((site ? `/${locale}/p/${site}` : `/${locale}`) as Route);
}

// ---------------------------------------------------------------------------
// The test bank (development only; the API answers 404 in production)
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Pay by plate: the "Pay here" poster on the wall
// ---------------------------------------------------------------------------

/** The site and plate as the API wants them, or `null` when they cannot be right. */
function plateLookup(siteCode: string, plate: string, plateProvince: string) {
  const plateId = tidyPlate(plate);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(siteCode) || plateId.length < 2) return null;
  return { siteCode, plateId, plateProvince: province(plateProvince) };
}

/** `POST /pay-by-plate/lookup` — the motorcycle parked here with this plate. */
export async function plateLookupAction(
  siteCode: string,
  plate: string,
  plateProvince: string = DEFAULT_PROVINCE,
): Promise<Result<PlateParking>> {
  const body = plateLookup(siteCode, plate, plateProvince);
  if (!body) return refuse("PARK_SESSION_NOT_FOUND");
  return call<PlateParking>("/pay-by-plate/lookup", { body });
}

/** `POST /pay-by-plate/pay` — a KHQR for the fee of the motorcycle with this plate. */
export async function platePayAction(
  siteCode: string,
  plate: string,
  plateProvince: string = DEFAULT_PROVINCE,
): Promise<Result<KhqrIntent>> {
  const body = plateLookup(siteCode, plate, plateProvince);
  if (!body) return refuse("PARK_SESSION_NOT_FOUND");
  return call<KhqrIntent>("/pay-by-plate/pay", { body });
}

/** `POST /pay-by-plate/status` — whether the bank confirmed the payment. */
export async function platePaymentStatusAction(
  siteCode: string,
  plate: string,
  paymentId: string,
  plateProvince: string = DEFAULT_PROVINCE,
): Promise<Result<PaymentStatusResponse>> {
  const body = plateLookup(siteCode, plate, plateProvince);
  if (!body || !isUuid(paymentId)) return refuse("PAYMENT_NOT_FOUND");
  return call<PaymentStatusResponse>("/pay-by-plate/status", { body: { ...body, paymentId } });
}

/** Play the bank: mark a test payment PAID or FAILED. */
export async function testBankAction(
  paymentId: string,
  result: "PAID" | "FAILED",
): Promise<Result<null>> {
  if (!isUuid(paymentId)) return refuse("PAYMENT_NOT_FOUND");
  const answer = await call<unknown>(`/payments/test-bank/${paymentId}/confirm`, {
    body: { result },
  });
  return answer.ok ? { ok: true, data: null } : answer;
}
