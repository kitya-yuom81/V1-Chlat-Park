import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/admin/action-form";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { EmptyState, ErrorState } from "@/components/admin/states";
import { StatusBadge } from "@/components/admin/status-badge";
import { createOwnerAction, suspendOwnerAction } from "@/lib/admin/actions";
import { failureFromError, type AdminFailure } from "@/lib/admin/errors";
import { formatDate } from "@/lib/admin/format";
import { fetchOwners } from "@/lib/admin/queries";
import type { AdminOwner, OwnersResponse } from "@/lib/admin/types";
import { getAccessToken } from "@/lib/auth/session";
import { Link } from "@/lib/i18n/navigation";

const INPUT_CLASS =
  "h-10 w-full rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-900 outline-none placeholder:text-ink-500 focus:border-ink-500 focus:ring-2 focus:ring-ink-100";

const PAGE_SIZES = [10, 20, 50, 100] as const;

interface OwnersSearchParams {
  search?: string;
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
 * Platform owner management — ADMIN-012.
 *
 * Creating an owner and suspending one are the API's decisions and the API's
 * audit rows. The console shows the outcome and the reason field; it never
 * shows or sets a password, and it never lets a suspension happen without a
 * reason.
 */
export default async function AdminOwnersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<OwnersSearchParams>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const query = await searchParams;
  const search = (query.search ?? "").trim().slice(0, 120) || undefined;
  const status =
    query.status === "active" || query.status === "suspended" ? query.status : undefined;
  const cursor = query.cursor?.trim() || undefined;
  const requestedLimit = Number(query.limit ?? 20);
  const limit = Number.isInteger(requestedLimit)
    ? Math.min(100, Math.max(1, requestedLimit))
    : 20;

  const t = await getTranslations({ locale, namespace: "admin.owners" });
  const common = await getTranslations({ locale, namespace: "admin.common" });
  const errors = await getTranslations({ locale, namespace: "admin.errors" });

  let data: OwnersResponse | null = null;
  let failure: AdminFailure | null = null;

  const token = await getAccessToken();

  if (!token) {
    failure = { key: "sessionRequired" };
  } else {
    try {
      data = await fetchOwners({ status, search, cursor, limit }, token);
    } catch (error) {
      failure = failureFromError(error);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <section className="surface mt-6 rounded-lg p-5">
        <h2 className="text-lg font-semibold text-ink-900">{t("createTitle")}</h2>
        <p className="mt-1 text-sm text-ink-600">{t("createDescription")}</p>

        <ActionForm action={createOwnerAction} submitLabel={t("create")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm text-ink-700">
              {t("email")}
              <input
                type="email"
                name="email"
                required
                maxLength={320}
                placeholder={t("emailPlaceholder")}
                className={INPUT_CLASS}
              />
            </label>

            <label className="flex flex-col gap-1 text-sm text-ink-700">
              {t("displayName")}
              <input
                type="text"
                name="displayName"
                required
                minLength={1}
                maxLength={120}
                placeholder={t("displayNamePlaceholder")}
                className={INPUT_CLASS}
              />
            </label>
          </div>

          <p className="text-xs text-ink-500">{t("credentialsNote")}</p>
        </ActionForm>
      </section>

      <section className="surface mt-6 rounded-lg p-5">
        <h2 className="text-lg font-semibold text-ink-900">{t("filtersTitle")}</h2>

        <form method="get" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <label className="flex flex-col gap-1 text-sm text-ink-700">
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
            {t("statusFilter")}
            <select name="status" defaultValue={status ?? "all"} className={INPUT_CLASS}>
              <option value="all">{common("allStatuses")}</option>
              <option value="active">{common("active")}</option>
              <option value="suspended">{common("suspended")}</option>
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

          <button type="submit" className="btn btn-primary h-10">
            {common("apply")}
          </button>

          <Link href="/admin/owners" className="btn btn-secondary h-10 text-sm">
            {common("reset")}
          </Link>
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
        ) : !data || data.owners.length === 0 ? (
          <EmptyState title={t("empty")} message={t("emptyHint")} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[840px] text-left text-sm">
                <caption className="sr-only">{t("directory")}</caption>
                <thead className="bg-ink-50">
                  <tr>
                    <Th>{t("owner")}</Th>
                    <Th>{t("siteCount")}</Th>
                    <Th>{t("status")}</Th>
                    <Th>{t("createdAt")}</Th>
                    <Th>{common("actions")}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {data.owners.map((owner) => (
                    <OwnerRow
                      key={owner.id}
                      owner={owner}
                      locale={locale}
                      labels={{
                        active: common("active"),
                        suspended: common("suspended"),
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
              pathname="/admin/owners"
              query={{ search, status, limit }}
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

/** One owner, with its suspend/reinstate form in a disclosure. */
function OwnerRow({
  owner,
  locale,
  labels,
}: {
  owner: AdminOwner;
  locale: string;
  labels: {
    active: string;
    suspended: string;
    suspend: string;
    reinstate: string;
    suspendTitle: string;
    suspendReason: string;
    suspendHelp: string;
    reasonPlaceholder: string;
  };
}) {
  const actionLabel = owner.suspended ? labels.reinstate : labels.suspend;

  return (
    <tr className="align-top hover:bg-ink-50">
      <td className="px-4 py-4">
        <p className="font-medium text-ink-900">{owner.displayName}</p>
        <p className="text-xs text-ink-500">{owner.email}</p>
      </td>
      <td className="px-4 py-4 tabular-nums text-ink-700">{owner.siteCount}</td>
      <td className="px-4 py-4">
        <StatusBadge
          label={owner.suspended ? labels.suspended : labels.active}
          tone={owner.suspended ? "danger" : "success"}
        />
      </td>
      <td className="px-4 py-4 text-ink-600">{formatDate(owner.createdAt, locale)}</td>
      <td className="px-4 py-4">
        <details>
          <summary className="cursor-pointer rounded-md border border-ink-200 px-3 py-1.5 text-xs font-medium text-ink-700 hover:bg-ink-50">
            {labels.suspendTitle}
          </summary>

          <div className="mt-3 w-64">
            <p className="text-xs text-ink-600">{labels.suspendHelp}</p>

            <ActionForm
              action={suspendOwnerAction}
              submitLabel={actionLabel}
              className="mt-2 grid gap-2"
            >
              <input type="hidden" name="ownerId" value={owner.id} />
              <input type="hidden" name="suspended" value={owner.suspended ? "false" : "true"} />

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
