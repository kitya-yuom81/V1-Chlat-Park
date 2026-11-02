import { apiFetch } from "@/lib/api/client";

import type {
  AdoptionResponse,
  AuditResponse,
  OwnersResponse,
  RevenueResponse,
  SitesResponse,
  UsersResponse,
} from "./types";

/**
 * The admin console's read layer.
 *
 * Each function calls one endpoint from `docs/admin-api-contract.md` and
 * returns the unwrapped `data`; the shared client already turns the envelope
 * into `data` or an `ApiError`. `cache: "no-store"` is deliberate: a report
 * must never be served from a stale cache (design.md §4.3 — the revenue
 * figures are derived on every request, never stored).
 *
 * These functions are called from server components, so the access token is
 * read from the HttpOnly cookie and never reaches the browser.
 */

/** Remove empty query values before they reach the API's strict whitelist. */
function clean(query: Record<string, string | number | boolean | undefined>) {
  return Object.fromEntries(
    Object.entries(query).filter(([, value]) => value !== undefined && value !== ""),
  ) as Record<string, string | number | boolean>;
}

/** `GET /admin/revenue` — docs §2. */
export async function fetchRevenue(
  query: {
    from: string;
    to: string;
    siteId?: string;
    ownerId?: string;
    currency?: string;
  },
  token: string,
): Promise<RevenueResponse> {
  return apiFetch<RevenueResponse>({
    path: "/admin/revenue",
    token,
    query: clean(query),
    cache: "no-store",
  });
}

/** `GET /admin/adoption` — docs §3. */
export async function fetchAdoption(
  query: {
    from: string;
    to: string;
    siteId?: string;
    ownerId?: string;
    granularity?: "day" | "week" | "month";
  },
  token: string,
): Promise<AdoptionResponse> {
  return apiFetch<AdoptionResponse>({
    path: "/admin/adoption",
    token,
    query: clean(query),
    cache: "no-store",
  });
}

/** `GET /admin/sites` — docs §4. */
export async function fetchSites(
  query: {
    status?: "active" | "deactivated";
    ownerId?: string;
    cursor?: string;
    limit: number;
  },
  token: string,
): Promise<SitesResponse> {
  return apiFetch<SitesResponse>({
    path: "/admin/sites",
    token,
    query: clean(query),
    cache: "no-store",
  });
}

/** `GET /admin/owners` — docs §7. */
export async function fetchOwners(
  query: {
    status?: "active" | "suspended";
    search?: string;
    cursor?: string;
    limit: number;
  },
  token: string,
): Promise<OwnersResponse> {
  return apiFetch<OwnersResponse>({
    path: "/admin/owners",
    token,
    query: clean(query),
    cache: "no-store",
  });
}

/** `GET /admin/users` — docs §10. */
export async function fetchUsers(
  query: {
    role?: "super_admin" | "owner" | "guard" | "user";
    status?: "active" | "suspended" | "pending";
    search?: string;
    cursor?: string;
    limit: number;
  },
  token: string,
): Promise<UsersResponse> {
  return apiFetch<UsersResponse>({
    path: "/admin/users",
    token,
    query: clean(query),
    cache: "no-store",
  });
}

/** `GET /admin/audit` — docs §12. */
export async function fetchAudit(
  query: {
    from?: string;
    to?: string;
    action?: string;
    outcome?: "SUCCESS" | "FAILURE" | "DENIED";
    actorUserId?: string;
    siteId?: string;
    targetType?: string;
    cursor?: string;
    limit: number;
  },
  token: string,
): Promise<AuditResponse> {
  return apiFetch<AuditResponse>({
    path: "/admin/audit",
    token,
    query: clean(query),
    cache: "no-store",
  });
}
