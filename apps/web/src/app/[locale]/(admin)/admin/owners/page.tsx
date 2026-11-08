import type { AdminOwnersResponse } from "@chlat/contracts";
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

/** Platform owners (docs/admin-api-contract.md §7), from `GET /admin/owners`. */
export default async function AdminOwnersPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ search?: string; status?: string; cursor?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const te = await getTranslations({ locale, namespace: "admin.empty" });
  const t = await getTranslations({ locale, namespace: "admin.eyebrows" });
  const requested = await searchParams;

  const search = (requested.search ?? "").trim().slice(0, 120);
  const status =
    requested.status === "active" || requested.status === "suspended"
      ? requested.status
      : undefined;
  const cursor = requested.cursor?.trim() || undefined;
  const filters = { search: search || undefined, status };
  const base = `/${locale}/admin/owners`;
  const path = `${base}${queryString({ ...filters, cursor })}`;
  const filtered = Boolean(search || status);

  const access = await requireAdmin(locale, path);
  if (access.kind === "forbidden") return <AdminForbidden locale={locale} />;
  if (access.kind === "unavailable") return <AdminUnavailable retryHref={path} />;

  const result = await adminGet<AdminOwnersResponse>(access.token, locale, path, "/admin/owners", {
    ...filters,
    cursor,
    limit: 20,
  });
  const owners = result.ok ? result.data.owners : [];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow={t("owners")}
        title="Platform owners"
        subtitle="Parking businesses and how many sites each one runs."
      />

      <form
        method="GET"
        className="surface mt-6 grid gap-4 rounded-xl p-4 sm:grid-cols-2 lg:grid-cols-[1fr_200px_auto_auto] lg:items-end"
      >
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          Name or email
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
            <option value="suspended">Suspended</option>
          </select>
        </label>
        <button
          type="submit"
          className="h-10 rounded-md admin-btn-primary px-4 text-sm font-medium"
        >
          Apply
        </button>
        <a
          href={`/${locale}/admin/owners`}
          className="inline-flex h-10 items-center justify-center rounded-md border border-ink-200 px-4 text-sm font-medium text-ink-700 hover:bg-ink-50"
        >
          Reset
        </a>
      </form>

      {!result.ok && <ErrorNotice error={result.error} retryHref={path} resetHref={base} />}

      {result.ok && (
        <section className="mt-8 grid gap-4 sm:grid-cols-3">
          <StatCard label="Owners on this page" value={formatCount(owners.length, locale)} />
          <StatCard
            label="Active"
            value={formatCount(owners.filter((owner) => !owner.suspended).length, locale)}
          />
          <StatCard
            label="Suspended"
            value={formatCount(owners.filter((owner) => owner.suspended).length, locale)}
          />
        </section>
      )}

      {result.ok && (
        <Panel title="Owner directory">
          <DataTable
            headers={["Owner", "Email", "Sites", "Status", "Created"]}
            empty={filtered ? te("ownersFiltered") : te("ownersNone")}
            emptyAction={filtered ? { href: base, label: te("clearFilters") } : undefined}
            rows={owners.map((owner) => [
              <span key="n" className="font-medium text-ink-900">
                {owner.displayName ?? "—"}
              </span>,
              owner.email ?? "—",
              formatCount(owner.siteCount, locale),
              <StatusBadge key="b" active={!owner.suspended} on="Active" off="Suspended" />,
              formatDate(owner.createdAt, locale),
            ])}
          />
          {result.data.page.hasMore && result.data.page.nextCursor && (
            <div className="flex justify-end border-t border-ink-100 px-5 py-4">
              <a
                href={`/${locale}/admin/owners${queryString({ ...filters, cursor: result.data.page.nextCursor })}`}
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
