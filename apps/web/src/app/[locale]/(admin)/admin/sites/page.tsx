import type { AdminSitesResponse } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import {
  AdminForbidden,
  AdminUnavailable,
  DataTable,
  ErrorNotice,
  PageHeader,
  Panel,
  StatCard,
  StatusBadge,
} from "@/components/admin/ui";
import { formatCount, formatDate } from "@/lib/admin/format";
import { adminGet, queryString, requireAdmin } from "@/lib/admin/server";
import { isUuid } from "@/lib/validation/uuid";

/** Platform sites (docs/admin-api-contract.md §4), from `GET /admin/sites`. */
export default async function AdminSitesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    search?: string;
    status?: string;
    ownerId?: string;
    cursor?: string;
    limit?: string;
  }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const te = await getTranslations({ locale, namespace: "admin.empty" });
  const t = await getTranslations({ locale, namespace: "admin.eyebrows" });
  const requested = await searchParams;

  const search = (requested.search ?? "").trim().slice(0, 120);
  const status =
    requested.status === "active" || requested.status === "deactivated"
      ? requested.status
      : undefined;
  const ownerId = requested.ownerId && isUuid(requested.ownerId) ? requested.ownerId : undefined;
  const limit = [10, 20, 50, 100].includes(Number(requested.limit)) ? Number(requested.limit) : 20;
  const cursor = requested.cursor?.trim() || undefined;
  const filters = {
    search: search || undefined,
    status,
    ownerId,
    limit: limit === 20 ? undefined : limit,
  };
  const base = `/${locale}/admin/sites`;
  const path = `${base}${queryString({ ...filters, cursor })}`;
  const filtered = Boolean(search || status || ownerId);

  const access = await requireAdmin(locale, path);
  if (access.kind === "forbidden") return <AdminForbidden locale={locale} />;
  if (access.kind === "unavailable") return <AdminUnavailable retryHref={path} />;

  const result = await adminGet<AdminSitesResponse>(access.token, locale, path, "/admin/sites", {
    ...filters,
    limit,
    cursor,
  });
  const sites = result.ok ? result.data.sites : [];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow={t("sites")}
        title="Platform sites"
        subtitle="Every parking site, its owner, status and current activity."
      />

      <form
        method="GET"
        className="surface mt-6 grid gap-4 rounded-xl p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-[1fr_180px_1fr_120px_auto_auto] xl:items-end"
      >
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          Site name or code
          <input
            name="search"
            type="search"
            maxLength={120}
            defaultValue={search}
            className="h-10 rounded-md border border-ink-200 px-3"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          Status
          <select
            name="status"
            defaultValue={status ?? ""}
            className="h-10 rounded-md border border-ink-200 px-3"
          >
            <option value="">All</option>
            <option value="active">Active</option>
            <option value="deactivated">Deactivated</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          Owner ID
          <input
            name="ownerId"
            defaultValue={ownerId ?? ""}
            placeholder="Owner UUID"
            className="h-10 rounded-md border border-ink-200 px-3"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          Page size
          <select
            name="limit"
            defaultValue={String(limit)}
            className="h-10 rounded-md border border-ink-200 px-3"
          >
            {[10, 20, 50, 100].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="h-10 rounded-md admin-btn-primary px-4 text-sm font-medium"
        >
          Apply
        </button>
        <a
          href={`/${locale}/admin/sites`}
          className="inline-flex h-10 items-center justify-center rounded-md border border-ink-200 px-4 text-sm font-medium text-ink-700 hover:bg-ink-50"
        >
          Reset
        </a>
      </form>

      {!result.ok && <ErrorNotice error={result.error} retryHref={path} resetHref={base} />}

      {result.ok && (
        <section className="mt-8 grid gap-4 sm:grid-cols-3">
          <StatCard label="Sites on this page" value={formatCount(sites.length, locale)} />
          <StatCard
            label="Active"
            value={formatCount(sites.filter((site) => site.status === "active").length, locale)}
          />
          <StatCard
            label="Open sessions"
            value={formatCount(
              sites.reduce((total, site) => total + site.activeSessionCount, 0),
              locale,
            )}
            note="Waiting, parked, or leaving"
          />
        </section>
      )}

      {result.ok && (
        <Panel title="Site directory">
          <DataTable
            minWidth={900}
            headers={[
              "Site",
              "Owner",
              "Status",
              "Currency · time zone",
              "Open sessions",
              "Created",
            ]}
            empty={filtered ? te("sitesFiltered") : te("sitesNone")}
            emptyAction={filtered ? { href: base, label: te("clearFilters") } : undefined}
            rows={sites.map((site) => [
              <div key="s">
                <p className="font-medium text-ink-900">{site.name}</p>
                <p className="text-xs text-ink-500">{site.code}</p>
              </div>,
              <div key="o">
                <p className="text-ink-900">{site.owner.displayName}</p>
                <p className="text-xs text-ink-500">{site.owner.email ?? "—"}</p>
              </div>,
              <StatusBadge
                key="b"
                active={site.status === "active"}
                on="Active"
                off="Deactivated"
              />,
              `${site.currency} · ${site.timeZone}`,
              formatCount(site.activeSessionCount, locale),
              formatDate(site.createdAt, locale),
            ])}
          />
          {result.data.page.hasMore && result.data.page.nextCursor && (
            <div className="flex justify-end border-t border-ink-100 px-5 py-4">
              <a
                href={`/${locale}/admin/sites${queryString({ ...filters, cursor: result.data.page.nextCursor })}`}
                className="rounded-md border border-ink-200 px-4 py-2 text-sm font-medium text-ink-700 hover:bg-ink-50"
              >
                Next page
              </a>
            </div>
          )}
        </Panel>
      )}
    </main>
  );
}
