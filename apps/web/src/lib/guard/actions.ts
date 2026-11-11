"use server";

import type {
  DeviceLinkPreview,
  EntryScanResult,
  ExitScanResult,
  ParkingSession,
  RegistrationRequest,
} from "@chlat/contracts";
import type { Route } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { API_PREFIX } from "@chlat/contracts/prefix";

import { apiFetch, ApiError } from "@/lib/api/client";
import {
  ACCESS_COOKIE,
  cookieOptions,
  type IssuedTokens,
  REFRESH_COOKIE,
  REFRESH_MAX_AGE_SECONDS,
  safeNextPath,
} from "@/lib/auth/cookie-options";
import { internalApiUrl } from "@/lib/auth/session";
import { isUuid } from "@/lib/validation/uuid";

import { isOpaqueToken, SIGNED_OUT, type GuardActionResult } from "./scan-codes";

/**
 * The guard tablet's actions. Each runs on the server, reads the access token
 * from its HttpOnly cookie, calls the API, and returns a plain result the
 * screen can show — the token never reaches the browser's JavaScript.
 *
 * The API decides everything: whether a QR is valid, whether the motorcycle
 * may enter, whether the fee is paid. These actions only carry the guard's
 * scan to it and bring its answer back.
 */

async function call<T>(
  path: string,
  init: { method?: "GET" | "POST"; body?: unknown; query?: Record<string, string> } = {},
): Promise<GuardActionResult<T>> {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  if (!token) {
    return { ok: false, code: SIGNED_OUT, message: "Signed out.", requestId: null };
  }
  try {
    const data = await apiFetch<T>({
      path,
      method: init.method ?? "POST",
      body: init.body,
      query: init.query,
      token,
      cache: "no-store",
    });
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError) {
      return {
        ok: false,
        code: error.isUnauthorized ? SIGNED_OUT : error.code,
        message: error.message,
        requestId: error.requestId ?? null,
      };
    }
    return {
      ok: false,
      code: "SERVICE_UNAVAILABLE",
      message: "The API could not be reached.",
      requestId: null,
    };
  }
}

/** A refusal made here, before the API is asked (a malformed scan or id). */
function refuse<T>(code: string): GuardActionResult<T> {
  return { ok: false, code, message: code, requestId: null };
}

// ---------------------------------------------------------------------------
// The gate
// ---------------------------------------------------------------------------

/** `POST /gate/entry/scan` — a member's SmartPass or a guest's entry QR. */
export async function scanEntryAction(
  siteId: string,
  qrPayload: string,
): Promise<GuardActionResult<EntryScanResult>> {
  const payload = qrPayload.trim();
  if (!isUuid(siteId) || !payload || payload.length > 200) return refuse("SCAN_QR_INVALID");
  return call<EntryScanResult>("/gate/entry/scan", { body: { siteId, qrPayload: payload } });
}

/** `POST /gate/entry/guest/{sessionId}/confirm` — the guard compared the plate. */
export async function confirmGuestEntryAction(
  sessionId: string,
): Promise<GuardActionResult<ParkingSession>> {
  if (!isUuid(sessionId)) return refuse("PARK_SESSION_NOT_FOUND");
  return call<ParkingSession>(`/gate/entry/guest/${sessionId}/confirm`, {
    body: { plateMatches: true },
  });
}

/** `POST /gate/exit/scan` — the rider's exit pass. */
export async function scanExitAction(
  siteId: string,
  qrPayload: string,
): Promise<GuardActionResult<ExitScanResult>> {
  const payload = qrPayload.trim();
  if (!isUuid(siteId) || !payload || payload.length > 200) return refuse("SCAN_QR_INVALID");
  return call<ExitScanResult>("/gate/exit/scan", { body: { siteId, qrPayload: payload } });
}

/** `POST /gate/exit/{sessionId}/approve` — release the motorcycle. */
export async function approveExitAction(
  sessionId: string,
  exitPassId: string,
): Promise<GuardActionResult<ParkingSession>> {
  if (!isUuid(sessionId) || !isUuid(exitPassId)) return refuse("SCAN_QR_INVALID");
  return call<ParkingSession>(`/gate/exit/${sessionId}/approve`, { body: { exitPassId } });
}

// ---------------------------------------------------------------------------
// Registrations and new phones
// ---------------------------------------------------------------------------

/**
 * `POST /registrations/scan` — a member's registration QR, or their SmartPass
 * before a guard approved it (one QR from the first day).
 */
export async function scanRegistrationAction(
  siteId: string,
  qrToken: string,
): Promise<GuardActionResult<RegistrationRequest>> {
  const token = qrToken.trim();
  // Anything else (an exit pass, a guest QR) is not a registration: say so
  // here instead of sending it on.
  const smartPass = /^SP1\.[0-9a-f-]{36}\.\d{1,9}\.[A-Za-z0-9_-]{32}$/.test(token);
  if (!isUuid(siteId) || !(isOpaqueToken(token) || smartPass)) return refuse("SCAN_QR_INVALID");
  return call<RegistrationRequest>("/registrations/scan", { body: { siteId, qrToken: token } });
}

/** `POST /registrations/{id}/approve` — all three checks ticked. */
export async function approveRegistrationAction(
  registrationId: string,
  siteId: string,
): Promise<GuardActionResult<RegistrationRequest>> {
  if (!isUuid(registrationId) || !isUuid(siteId)) return refuse("REGISTRATION_NOT_FOUND");
  return call<RegistrationRequest>(`/registrations/${registrationId}/approve`, {
    body: {
      siteId,
      checklist: { riderMatchesPhoto: true, motorcycleMatchesPhoto: true, plateMatches: true },
    },
  });
}

/** `POST /registrations/{id}/reject` — the reason is shown to the member. */
export async function rejectRegistrationAction(
  registrationId: string,
  siteId: string,
  reason: string,
): Promise<GuardActionResult<RegistrationRequest>> {
  const text = reason.trim().slice(0, 500);
  if (!isUuid(registrationId) || !isUuid(siteId)) return refuse("REGISTRATION_NOT_FOUND");
  if (!text) return refuse("VALIDATION_FAILED");
  return call<RegistrationRequest>(`/registrations/${registrationId}/reject`, {
    body: { siteId, reason: text },
  });
}

/** `POST /guard/device-links/scan` — the QR on a member's new phone. */
export async function scanDeviceLinkAction(
  siteId: string,
  qrToken: string,
): Promise<GuardActionResult<DeviceLinkPreview>> {
  const token = qrToken.trim();
  if (!isUuid(siteId) || !isOpaqueToken(token)) return refuse("SCAN_QR_INVALID");
  return call<DeviceLinkPreview>("/guard/device-links/scan", { body: { siteId, qrToken: token } });
}

/** `POST /guard/device-links/{id}/approve` — sign the member in on the new phone. */
export async function approveDeviceLinkAction(
  deviceLinkId: string,
  siteId: string,
  revokeOtherSessions: boolean,
): Promise<GuardActionResult<null>> {
  if (!isUuid(deviceLinkId) || !isUuid(siteId)) return refuse("SCAN_QR_INVALID");
  return call<null>(`/guard/device-links/${deviceLinkId}/approve`, {
    body: { siteId, revokeOtherSessions },
  });
}

// ---------------------------------------------------------------------------
// Signing in
// ---------------------------------------------------------------------------

/** What the guard sign-in form shows after a failed attempt. */
export interface GuardSignInState {
  error: "invalid" | "suspended" | "rateLimited" | "unavailable" | null;
  /** The Guard ID typed, so the form keeps it (never the password). */
  guardId: string;
}

/**
 * Sign a guard in with their Guard ID: `POST /auth/login` with `guardId`.
 * One message for every failure the guard can fix — the API never says
 * whether the Guard ID exists.
 */
export async function guardSignInAction(
  _previous: GuardSignInState,
  form: FormData,
): Promise<GuardSignInState> {
  const locale = form.get("locale") === "km" ? "km" : "en";
  const guardId = String(form.get("guardId") ?? "")
    .trim()
    .toUpperCase()
    .slice(0, 40);
  const password = String(form.get("password") ?? "");
  const next = safeNextPath(form.get("next") ?? `/${locale}/guard`, locale);

  if (!guardId || password.length < 8) {
    return { error: "invalid", guardId };
  }

  let response: Response;
  try {
    response = await fetch(`${internalApiUrl()}${API_PREFIX}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ guardId, password }),
      cache: "no-store",
    });
  } catch {
    return { error: "unavailable", guardId };
  }

  const payload = (await response.json().catch(() => null)) as {
    data?: IssuedTokens;
    error?: { code?: string };
  } | null;

  if (!response.ok || !payload?.data) {
    const code = payload?.error?.code;
    if (code === "AUTH_ACCOUNT_SUSPENDED") return { error: "suspended", guardId };
    if (code === "RATE_LIMITED") return { error: "rateLimited", guardId };
    if (response.status === 400 || response.status === 401) return { error: "invalid", guardId };
    return { error: "unavailable", guardId };
  }

  const jar = await cookies();
  jar.set(ACCESS_COOKIE, payload.data.accessToken, cookieOptions(payload.data.expiresIn));
  jar.set(REFRESH_COOKIE, payload.data.refreshToken, cookieOptions(REFRESH_MAX_AGE_SECONDS));
  // A guard lands on the tablet, never on a page outside it.
  redirect((next.startsWith(`/${locale}/guard`) ? next : `/${locale}/guard`) as Route);
}
