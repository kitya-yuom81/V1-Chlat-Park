import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { ActionForm } from "@/components/admin/action-form";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { EmptyState, ErrorState } from "@/components/admin/states";
import { StatusBadge } from "@/components/admin/status-badge";
import { createSiteAction, deactivateSiteAction } from "@/lib/admin/actions";
import { failureFromError, type AdminFailure } from "@/lib/admin/errors";
import { formatDate } from "@/lib/admin/format";
import { fetchSites } from "@/lib/admin/queries";
import type { AdminSite, SitesResponse } from "@/lib/admin/types";
import { getAccessToken } from "@/lib/auth/session";
import { Link } from "@/lib/i18n/navigation";

const INPUT_CLASS =
  "h-10 w-full rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-900 outline-none placeholder:text-ink-500 focus:border-ink-500 focus:ring-2 focus:ring-ink-100";

const PAGE_SIZES = [10, 20, 50, 100] as const;

interface SitesSearchParams {
  status?: string;
  ownerId?: string;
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
 * Platform site management — ADMIN-012 (every change is audited by the API).
 *
 * The list, the create form and the deactivation form all call the contract
 * endpoints. Deactivation is a soft delete with a mandatory reason; the
 * console renders the form but does not decide whether the action is allowed.
 */
export default async function AdminSitesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<SitesSearchParams>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const query = await searchParams;
  const status =
    query.status === "active" || query.status === "deactivated" ? query.status : undefined;
  const ownerId = (query.ownerId ?? "").trim().slice(0, 100) || undefined;
  const cursor = query.cursor?.trim() || undefined;
  const requestedLimit = Number(query.limit ?? 20);
  const limit = Number.isInteger(requestedLimit)
    ? Math.min(100, Math.max(1, requestedLimit))
    : 20;

  const t = await getTranslations({ locale, namespace: "admin.sites" });
  const common = await getTranslations({ locale, namespace: "admin.common" });
  const errors = await getTranslations({ locale, namespace: "admin.errors" });

  let data: SitesResponse | null = null;
  let failure: AdminFailure | null = null;

  const token = await getAccessToken();

  if (!token) {
    failure = { key: "sessionRequired" };
  } else {
    try {
      data = await fetchSites({ status, ownerId, cursor, limit }, token);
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

        <ActionForm action={createSiteAction} submitLabel={t("create")}>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm text-ink-700">
              {t("ownerId")}
              <input type="text" name="ownerId" required maxLength={64} className={INPUT_CLASS} />
            </label>

            <label className="flex flex-col gap-1 text-sm text-ink-700">
              {t("name")}
              <input
                type="text"
                name="name"
                required
                minLength={2}
                maxLength={120}
                placeholder={t("namePlaceholder")}
                className={INPUT_CLASS}
              />
            </label>

            <label className="flex flex-col gap-1 text-sm text-ink-700">
              {t("code")}
              <input
                type="text"
                name="code"
                required
                minLength={2}
                maxLength={64}
                pattern="[a-z0-9]+(-[a-z0-9]+)*"
                placeholder={t("codePlaceholder")}
                className={INPUT_CLASS}
              />
            </label>

            <label className="flex flex-col gap-1 text-sm text-ink-700">
              {t("timeZone")}
              <input
                type="text"
                name="timeZone"
                required
                defaultValue="Asia/Phnom_Penh"
                maxLength={64}
                placeholder={t("timeZonePlaceholder")}
                className={INPUT_CLASS}
              />
            </label>

            <label className="flex flex-col gap-1 text-sm text-ink-700">
              {t("currency")}
              <input
                type="text"
                name="currency"
                required
                defaultValue="USD"
                minLength={3}
                maxLength={3}
                pattern="[A-Za-z]{3}"
                placeholder={t("currencyPlaceholder")}
                className={INPUT_CLASS}
              />
            </label>

            <label className="flex flex-col gap-1 text-sm text-ink-700">
              {t("address")}
              <input
                type="text"
                name="address"
                maxLength={255}
                placeholder={t("addressPlaceholder")}
                className={INPUT_CLASS}
              />
            </label>
          </div>
        </ActionForm>
      </section>

      <section className="surface mt-6 rounded-lg p-5">
        <h2 className="text-lg font-semibold text-ink-900">{t("filtersTitle")}</h2>

        <form method="get" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5 lg:items-end">
          <label className="flex flex-col gap-1 text-sm text-ink-700">
            {t("statusFilter")}
            <select name="status" defaultValue={status ?? "all"} className={INPUT_CLASS}>
              <option value="all">{common("allStatuses")}</option>
              <option value="active">{common("active")}</option>
              <option value="deactivated">{common("deactivated")}</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm text-ink-700">
            {t("ownerIdFilter")}
            <input
              type="text"
              name="ownerId"
              defaultValue={ownerId ?? ""}
              maxLength={100}
              placeholder={t("ownerIdPlaceholder")}
              className={INPUT_CLASS}
            />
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

          <Link href="/admin/sites" className="btn btn-secondary h-10 text-sm">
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
        ) : !data || data.sites.length === 0 ? (
          <EmptyState title={t("empty")} message={t("emptyHint")} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[960px] text-left text-sm">
                <caption className="sr-only">{t("directory")}</caption>
                <thead className="bg-ink-50">
                  <tr>
                    <Th>{t("site")}</Th>
                    <Th>{t("owner")}</Th>
                    <Th>{t("status")}</Th>
                    <Th>{t("currency")}</Th>
                    <Th>{t("activeSessions")}</Th>
                    <Th>{t("createdAt")}</Th>
                    <Th>{common("actions")}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {data.sites.map((site) => (
                    <SiteRow
                      key={site.id}
                      site={site}
                      locale={locale}
                      labels={{
                        active: common("active"),
                        deactivated: common("deactivated"),
                        deactivateTitle: t("deactivateTitle"),
                        deactivateReason: t("deactivateReason"),
                        deactivateHelp: t("deactivateHelp"),
                        deactivateSubmit: t("deactivateSubmit"),
                        reasonPlaceholder: common("reasonPlaceholder"),
                        notAvailable: common("notAvailable"),
                      }}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              pathname="/admin/sites"
              query={{
                status,
                ownerId,
                limit,
              }}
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

/** One site, with its deactivation form in a disclosure. */
function SiteRow({
  site,
  locale,
  labels,
}: {
  site: AdminSite;
  locale: string;
  labels: {
    active: string;
    deactivated: string;
    deactivateTitle: string;
    deactivateReason: string;
    deactivateHelp: string;
    deactivateSubmit: string;
    reasonPlaceholder: string;
    notAvailable: string;
  };
}) {
  const statusLabel = site.status === "active" ? labels.active : labels.deactivated;

  return (
    <tr className="align-top hover:bg-ink-50">
      <td className="px-4 py-4">
        <p className="font-medium text-ink-900">{site.name}</p>
        <p className="font-mono text-xs text-ink-500">{site.code}</p>
      </td>
      <td className="px-4 py-4">
        <p className="text-ink-900">{site.owner.displayName || labels.notAvailable}</p>
        <p className="text-xs text-ink-500">{site.owner.email || labels.notAvailable}</p>
      </td>
      <td className="px-4 py-4">
        <StatusBadge
          label={statusLabel}
          tone={site.status === "active" ? "success" : "neutral"}
        />
      </td>
      <td className="px-4 py-4">
        <p className="text-ink-900">{site.currency}</p>
        <p className="text-xs text-ink-500">{site.timeZone}</p>
      </td>
      <td className="px-4 py-4 tabular-nums text-ink-700">{site.activeSessionCount}</td>
      <td className="px-4 py-4 text-ink-600">{formatDate(site.createdAt, locale)}</td>
      <td className="px-4 py-4">
        {site.status === "active" ? (
          <details>
            <summary className="cursor-pointer rounded-md border border-ink-200 px-3 py-1.5 text-xs font-medium text-ink-700 hover:bg-ink-50">
              {labels.deactivateTitle}
            </summary>

            <div className="mt-3 w-64">
              <p className="text-xs text-ink-600">{labels.deactivateHelp}</p>

              <ActionForm
                action={deactivateSiteAction}
                submitLabel={labels.deactivateSubmit}
                className="mt-2 grid gap-2"
              >
                <input type="hidden" name="siteId" value={site.id} />

                <label className="flex flex-col gap-1 text-xs text-ink-700">
                  {labels.deactivateReason}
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
        ) : (
          <span className="text-xs text-ink-400">{labels.notAvailable}</span>
        )}
      </td>
    </tr>
  );
}
