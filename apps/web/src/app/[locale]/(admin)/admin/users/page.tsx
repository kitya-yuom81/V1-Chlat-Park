import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/admin/action-form";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { EmptyState, ErrorState } from "@/components/admin/states";
import { StatusBadge } from "@/components/admin/status-badge";
import { suspendUserAction } from "@/lib/admin/actions";
import { failureFromError, type AdminFailure } from "@/lib/admin/errors";
import { formatDate } from "@/lib/admin/format";
import { fetchUsers } from "@/lib/admin/queries";
import { USER_ROLES, type AdminUser, type UserRole, type UsersResponse } from "@/lib/admin/types";
import { getAccessToken } from "@/lib/auth/session";
import { Link } from "@/lib/i18n/navigation";

const INPUT_CLASS =
  "h-10 w-full rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-900 outline-none placeholder:text-ink-500 focus:border-ink-500 focus:ring-2 focus:ring-ink-100";

const PAGE_SIZES = [10, 20, 50, 100] as const;

/** The catalogue key that names each role. */
const ROLE_KEYS = {
  super_admin: "superAdmin",
  owner: "owner",
  guard: "guard",
  user: "user",
} as const satisfies Record<UserRole, string>;

interface UsersSearchParams {
  search?: string;
  role?: string;
  status?: string;
  cursor?: string;
  limit?: string;
}

/** A table header cell. */
function Th({ children }: { children: ReactNode }) {
  return (
    <th scope="col" className="whitespace-nowrap px-4 py-3 text-left font-medium text-ink-600">
      {children}
    </th>
  );
}

/**
 * Platform user management — ADMIN-012.
 *
 * Every account across every role, with the role and the resolved scope. The
 * list is read-only except for suspension, which the API audits and which
 * revokes the user's refresh tokens on the API side. The console never checks a
 * permission itself: a non-super-admin reaches this page and the API answers
 * 403, which the error state renders.
 */
export default async function AdminUsersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<UsersSearchParams>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const query = await searchParams;
  const search = (query.search ?? "").trim().slice(0, 120) || undefined;
  const role = USER_ROLES.includes(query.role as UserRole) ? (query.role as UserRole) : undefined;
  const status =
    query.status === "active" || query.status === "suspended" || query.status === "pending"
      ? query.status
      : undefined;
  const cursor = query.cursor?.trim() || undefined;
  const requestedLimit = Number(query.limit ?? 20);
  const limit = Number.isInteger(requestedLimit)
    ? Math.min(100, Math.max(1, requestedLimit))
    : 20;

  const t = await getTranslations({ locale, namespace: "admin.users" });
  const common = await getTranslations({ locale, namespace: "admin.common" });
  const errors = await getTranslations({ locale, namespace: "admin.errors" });

  let data: UsersResponse | null = null;
  let failure: AdminFailure | null = null;

  const token = await getAccessToken();

  if (!token) {
    failure = { key: "sessionRequired" };
  } else {
    try {
      data = await fetchUsers({ role, status, search, cursor, limit }, token);
    } catch (error) {
      failure = failureFromError(error);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <section className="surface mt-6 rounded-lg p-5">
        <h2 className="text-lg font-semibold text-ink-900">{t("filtersTitle")}</h2>

        <form method="get" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end">
          <label className="flex flex-col gap-1 text-sm text-ink-700 sm:col-span-2">
            {t("searchLabel")}
            <input
              type="search"
              name="search"
              defaultValue={search ?? ""}
              maxLength={120}
              placeholder={t("searchPlaceholder")}
              className={INPUT_CLASS}
            />
          </label>

          <label className="flex flex-col gap-1 text-sm text-ink-700">
            {t("roleFilter")}
            <select name="role" defaultValue={role ?? ""} className={INPUT_CLASS}>
              <option value="">{common("allRoles")}</option>
              {USER_ROLES.map((value) => (
                <option key={value} value={value}>
                  {t(`roles.${ROLE_KEYS[value]}`)}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm text-ink-700">
            {t("statusFilter")}
            <select name="status" defaultValue={status ?? ""} className={INPUT_CLASS}>
              <option value="">{common("allStatuses")}</option>
              <option value="active">{common("active")}</option>
              <option value="suspended">{common("suspended")}</option>
              <option value="pending">{common("pending")}</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm text-ink-700">
            {common("pageSize")}
            <select name="limit" defaultValue={String(limit)} className={INPUT_CLASS}>
              {PAGE_SIZES.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-end gap-2">
            <button type="submit" className="btn btn-primary h-10">
              {common("apply")}
            </button>
            <Link href="/admin/users" className="btn btn-secondary h-10 text-sm">
              {common("reset")}
            </Link>
          </div>
        </form>
      </section>

      <section className="surface mt-6 overflow-hidden rounded-lg">
        <div className="border-b border-ink-100 px-5 py-4">
          <h2 className="text-lg font-semibold text-ink-900">{t("directory")}</h2>
        </div>

        {failure ? (
          <div className="p-5">
            <ErrorState
              title={t("errorTitle")}
              message={errors(failure.key)}
              details={failure.details}
              requestId={failure.requestId}
              requestIdLabel={common("requestId")}
            />
          </div>
        ) : !data || data.users.length === 0 ? (
          <EmptyState title={t("empty")} message={t("emptyHint")} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <caption className="sr-only">{t("directory")}</caption>
                <thead className="bg-ink-50">
                  <tr>
                    <Th>{t("user")}</Th>
                    <Th>{t("role")}</Th>
                    <Th>{t("status")}</Th>
                    <Th>{t("scopeKind")}</Th>
                    <Th>{t("authzVersion")}</Th>
                    <Th>{t("createdAt")}</Th>
                    <Th>{common("actions")}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {data.users.map((user) => (
                    <UserRow
                      key={user.id}
                      user={user}
                      locale={locale}
                      roleLabel={t(`roles.${ROLE_KEYS[user.role]}`)}
                      labels={{
                        active: common("active"),
                        suspended: common("suspended"),
                        pending: common("pending"),
                        suspend: t("suspend"),
                        reinstate: t("reinstate"),
                        suspendTitle: t("suspendTitle"),
                        suspendReason: t("suspendReason"),
                        suspendHelp: t("suspendHelp"),
                        reasonPlaceholder: common("reasonPlaceholder"),
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              pathname="/admin/users"
              query={{ search, role, status, limit }}
              nextCursor={data.page.nextCursor}
              hasMore={data.page.hasMore}
              label={common("nextPage")}
            />
          </>
        )}
      </section>
    </main>
  );
}

/** One user, with the suspend/reinstate form in a disclosure. */
function UserRow({
  user,
  locale,
  roleLabel,
  labels,
}: {
  user: AdminUser;
  locale: string;
  roleLabel: string;
  labels: {
    active: string;
    suspended: string;
    pending: string;
    suspend: string;
    reinstate: string;
    suspendTitle: string;
    suspendReason: string;
    suspendHelp: string;
    reasonPlaceholder: string;
  };
}) {
  const suspended = user.status === "suspended";
  const statusLabel =
    user.status === "active"
      ? labels.active
      : user.status === "pending"
        ? labels.pending
        : labels.suspended;
  const statusTone = user.status === "active" ? "success" : suspended ? "danger" : "warning";

  return (
    <tr className="align-top hover:bg-ink-50">
      <td className="px-4 py-4">
        <p className="font-medium text-ink-900">{user.displayName}</p>
        <p className="text-xs text-ink-500">{user.email}</p>
      </td>
      <td className="px-4 py-4 text-ink-700">{roleLabel}</td>
      <td className="px-4 py-4">
        <StatusBadge label={statusLabel} tone={statusTone} />
      </td>
      <td className="px-4 py-4 font-mono text-xs text-ink-600">{user.scopeKind}</td>
      <td className="px-4 py-4 tabular-nums text-ink-700">{user.authzVersion}</td>
      <td className="px-4 py-4 text-ink-600">{formatDate(user.createdAt, locale)}</td>
      <td className="px-4 py-4">
        <details>
          <summary className="cursor-pointer rounded-md border border-ink-200 px-3 py-1.5 text-xs font-medium text-ink-700 hover:bg-ink-50">
            {labels.suspendTitle}
          </summary>

          <div className="mt-3 w-64">
            <p className="text-xs text-ink-600">{labels.suspendHelp}</p>

            <ActionForm
              action={suspendUserAction}
              submitLabel={suspended ? labels.reinstate : labels.suspend}
              className="mt-2 grid gap-2"
            >
              <input type="hidden" name="userId" value={user.id} />
              <input type="hidden" name="suspended" value={suspended ? "false" : "true"} />

              <label className="flex flex-col gap-1 text-xs text-ink-700">
                {labels.suspendReason}
                <textarea
                  name="reason"
                  required
                  minLength={1}
                  maxLength={500}
                  rows={2}
                  placeholder={labels.reasonPlaceholder}
                  className="w-full rounded-md border border-ink-200 bg-white px-2 py-1.5 text-sm text-ink-900 outline-none focus:border-ink-500 focus:ring-2 focus:ring-ink-100"
                />
              </label>
            </ActionForm>
          </div>
        </details>
      </td>
    </tr>
  );
}
