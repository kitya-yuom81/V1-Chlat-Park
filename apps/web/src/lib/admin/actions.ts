"use server";

import { revalidatePath } from "next/cache";

import { apiFetch } from "@/lib/api/client";
import { getAccessToken } from "@/lib/auth/session";

import type { ActionState } from "./action-state";
import { failureFromError } from "./errors";
import { resolveDateRange } from "./format";
import type { AuditExportResponse } from "./types";

/**
 * The admin console's write layer.
 *
 * Every privileged state change in the console goes through one of these
 * server actions (ADMIN-012). The action reads the access token from the
 * HttpOnly cookie, calls the contract endpoint, and lets the API decide
 * whether the change is allowed. The console never checks a permission
 * itself: hiding a button is UX, the API's answer is the authorization
 * (RBAC-004).
 *
 * The API audits each of these actions; the console does not write audit
 * rows and must not pretend to.
 */

/** Read a trimmed string field. */
function text(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

/** The state returned when there is no session. */
function sessionFailure(): ActionState {
  return { status: "error", failure: { key: "sessionRequired" } };
}

/** The state returned when the call fails. */
function failure(error: unknown): ActionState {
  return { status: "error", failure: failureFromError(error) };
}

/** A successful state with a catalogue message. */
function success(code: string, params?: Record<string, string | number>): ActionState {
  return params ? { status: "success", code, params } : { status: "success", code };
}

/**
 * Revalidate the console after a state change.
 *
 * A layout-level invalidation is used rather than a per-page path because the
 * console's pages live under `/[locale]`, and a stale list after a mutation is
 * exactly the failure this is meant to prevent. At pilot scale the extra
 * render costs nothing.
 */
function refreshConsole(): void {
  revalidatePath("/", "layout");
}

/** `POST /admin/sites` — docs §5. */
export async function createSiteAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const token = await getAccessToken();
  if (!token) return sessionFailure();

  const name = text(formData, "name");
  const address = text(formData, "address");

  try {
    await apiFetch({
      path: "/admin/sites",
      method: "POST",
      token,
      body: {
        ownerId: text(formData, "ownerId"),
        name,
        code: text(formData, "code"),
        ...(address ? { address } : {}),
        timeZone: text(formData, "timeZone"),
        currency: text(formData, "currency").toUpperCase(),
      },
      cache: "no-store",
    });

    refreshConsole();
    return success("siteCreated", { name });
  } catch (error) {
    return failure(error);
  }
}

/** `DELETE /admin/sites/{siteId}` — docs §6. */
export async function deactivateSiteAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const token = await getAccessToken();
  if (!token) return sessionFailure();

  const siteId = text(formData, "siteId");
  const reason = text(formData, "reason");

  try {
    await apiFetch({
      path: `/admin/sites/${encodeURIComponent(siteId)}`,
      method: "DELETE",
      token,
      body: { reason },
      cache: "no-store",
    });

    refreshConsole();
    return success("siteDeactivated");
  } catch (error) {
    return failure(error);
  }
}

/** `POST /admin/owners` — docs §8. */
export async function createOwnerAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const token = await getAccessToken();
  if (!token) return sessionFailure();

  const displayName = text(formData, "displayName");

  try {
    await apiFetch({
      path: "/admin/owners",
      method: "POST",
      token,
      body: {
        email: text(formData, "email"),
        displayName,
      },
      cache: "no-store",
    });

    refreshConsole();
    return success("ownerCreated", { name: displayName });
  } catch (error) {
    return failure(error);
  }
}

/** `POST /admin/owners/{ownerId}/suspend` — docs §9. */
export async function suspendOwnerAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const token = await getAccessToken();
  if (!token) return sessionFailure();

  const ownerId = text(formData, "ownerId");
  const suspended = text(formData, "suspended") === "true";

  try {
    await apiFetch({
      path: `/admin/owners/${encodeURIComponent(ownerId)}/suspend`,
      method: "POST",
      token,
      body: { reason: text(formData, "reason"), suspended },
      cache: "no-store",
    });

    refreshConsole();
    return success(suspended ? "ownerSuspended" : "ownerReinstated");
  } catch (error) {
    return failure(error);
  }
}

/** `POST /admin/users/{userId}/suspend` — docs §11. */
export async function suspendUserAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const token = await getAccessToken();
  if (!token) return sessionFailure();

  const userId = text(formData, "userId");
  const suspended = text(formData, "suspended") === "true";

  try {
    await apiFetch({
      path: `/admin/users/${encodeURIComponent(userId)}/suspend`,
      method: "POST",
      token,
      body: { reason: text(formData, "reason"), suspended },
      cache: "no-store",
    });

    refreshConsole();
    return success(suspended ? "userSuspended" : "userReinstated");
  } catch (error) {
    return failure(error);
  }
}

/**
 * `POST /admin/audit/export` — docs §13.
 *
 * The export is itself an audited action on the API side; the console sends
 * the filter and the format and shows the short-lived download link. It never
 * fetches the file itself, so the export limit and the rate limit are the
 * API's to enforce.
 */
export async function exportAuditAction(
  _previous: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const token = await getAccessToken();
  if (!token) return sessionFailure();

  const resolved = resolveDateRange(text(formData, "from"), text(formData, "to"));

  if (!resolved.ok) {
    return { status: "error", failure: { key: "validation" } };
  }

  const action = text(formData, "action");
  const format = text(formData, "format") === "json" ? "json" : "csv";

  try {
    const result = await apiFetch<AuditExportResponse>({
      path: "/admin/audit/export",
      method: "POST",
      token,
      body: {
        from: resolved.range.from,
        to: resolved.range.to,
        ...(action ? { action } : {}),
        format,
      },
      cache: "no-store",
    });

    return success("exportReady", {
      rowCount: result.rowCount,
      downloadUrl: result.downloadUrl,
      expiresAt: result.expiresAt,
      format: result.format,
    });
  } catch (error) {
    return failure(error);
  }
}
