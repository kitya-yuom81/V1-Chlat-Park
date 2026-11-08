import type { AdminAuditResponse } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import {
  AdminForbidden,
  AdminUnavailable,
  DataTable,
  ErrorNotice,
  FilterProblem,
  PageHeader,
  Panel,
} from "@/components/admin/ui";
import { formatDateTime, periodFromDates } from "@/lib/admin/format";
import { periodProblem } from "@/lib/admin/period";
import { adminGet, queryString, requireAdmin } from "@/lib/admin/server";
import { isUuid } from "@/lib/validation/uuid";

const OUTCOMES = ["SUCCESS", "FAILURE", "DENIED"] as const;

const OUTCOME_STYLE: Record<(typeof OUTCOMES)[number], string> = {
  SUCCESS: "bg-green-50 text-green-700",
  FAILURE: "bg-red-50 text-red-700",
  DENIED: "bg-amber-50 text-amber-800",
};

/**
 * The audit log (docs/admin-api-contract.md §12), from `GET /admin/audit`.
 * Newest first; the last 7 days unless a period is chosen. An audit row is
 * the fact of an action — it never carries a token or a plate.
 */
export default async function AdminAuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    from?: string;
    to?: string;
    action?: string;
    outcome?: string;
    actorUserId?: string;
    siteId?: string;
    targetType?: string;
    cursor?: string;
  }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const te = await getTranslations({ locale, namespace: "admin.empty" });
  const t = await getTranslations({ locale, namespace: "admin.eyebrows" });
  const requested = await searchParams;

  const action = requested.action?.trim().slice(0, 80) || undefined;
  const targetType = requested.targetType?.trim().slice(0, 60) || undefined;
  const outcome = (OUTCOMES as readonly string[]).includes(requested.outcome ?? "")
    ? requested.outcome
    : undefined;
  const actorUserId =
    requested.actorUserId && isUuid(requested.actorUserId) ? requested.actorUserId : undefined;
  const siteId = requested.siteId && isUuid(requested.siteId) ? requested.siteId : undefined;
  const cursor = requested.cursor?.trim() || undefined;
  const filters = {
    from: requested.from,
    to: requested.to,
    action,
    outcome,
    actorUserId,
    siteId,
    targetType,
  };
  const base = `/${locale}/admin/audit`;
  const path = `${base}${queryString({ ...filters, cursor })}`;
  const filtered = Boolean(action || outcome || actorUserId || siteId || targetType);

  const access = await requireAdmin(locale, path);
  if (access.kind === "forbidden") return <AdminForbidden locale={locale} />;
  if (access.kind === "unavailable") return <AdminUnavailable retryHref={path} />;

  const problem = periodProblem(requested.from, requested.to);
  const result = problem
    ? null
    : await adminGet<AdminAuditResponse>(access.token, locale, path, "/admin/audit", {
        ...periodFromDates(requested.from, requested.to),
        action,
        outcome,
        actorUserId,
        siteId,
        targetType,
        cursor,
        limit: 50,
      });

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow={t("audit")}
        title="Audit log"
        subtitle="Who did what, where and when. The last 7 days unless you pick dates."
      />

      <form
        method="GET"
        className="surface mt-6 grid gap-4 rounded-xl p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          From
          <input
            type="date"
            name="from"
            defaultValue={requested.from ?? ""}
            className="h-10 rounded-md border border-ink-200 px-3"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          To
          <input
            type="date"
            name="to"
            defaultValue={requested.to ?? ""}
            className="h-10 rounded-md border border-ink-200 px-3"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          Action
          <input
            name="action"
            defaultValue={action ?? ""}
            placeholder="e.g. session.completed"
            className="h-10 rounded-md border border-ink-200 px-3"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          Outcome
          <select
            name="outcome"
            defaultValue={outcome ?? ""}
            className="h-10 rounded-md border border-ink-200 px-3"
          >
            <option value="">All</option>
            {OUTCOMES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          Actor user ID
          <input
            name="actorUserId"
            defaultValue={actorUserId ?? ""}
            className="h-10 rounded-md border border-ink-200 px-3"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          Site ID
          <input
            name="siteId"
            defaultValue={siteId ?? ""}
            className="h-10 rounded-md border border-ink-200 px-3"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          Target type
          <input
            name="targetType"
            defaultValue={targetType ?? ""}
            placeholder="e.g. parking_session"
            className="h-10 rounded-md border border-ink-200 px-3"
          />
        </label>
        <div className="flex items-end gap-2">
          <button
            type="submit"
            className="h-10 rounded-md admin-btn-primary px-4 text-sm font-medium"
          >
            Apply
          </button>
          <a
            href={`/${locale}/admin/audit`}
            className="inline-flex h-10 items-center rounded-md border border-ink-200 px-4 text-sm font-medium text-ink-700 hover:bg-ink-50"
          >
            Reset
          </a>
        </div>
      </form>

      {problem && <FilterProblem problem={problem} resetHref={base} />}
      {result && !result.ok && (
        <ErrorNotice error={result.error} retryHref={path} resetHref={base} />
      )}

      {result?.ok && (
        <Panel title="Entries">
          <DataTable
            minWidth={980}
            headers={["When", "Action", "Outcome", "Actor", "Target", "Site", "From"]}
            empty={filtered ? te("auditFiltered") : te("auditNone")}
            emptyAction={filtered ? { href: base, label: te("clearFilters") } : undefined}
            rows={result.data.entries.map((entry) => [
              <span key="w" className="whitespace-nowrap">
                {formatDateTime(entry.createdAt, locale)}
              </span>,
              <code key="a" className="text-xs">
                {entry.action}
              </code>,
              <span
                key="o"
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${OUTCOME_STYLE[entry.outcome]}`}
              >
                {entry.outcome}
              </span>,
              <div key="u">
                <p className="text-ink-900">{entry.actorRole ?? "public"}</p>
                <p className="max-w-[10rem] truncate text-xs text-ink-500">
                  {entry.actorUserId ?? "—"}
                </p>
              </div>,
              <div key="t">
                <p className="text-ink-900">{entry.targetType ?? "—"}</p>
                <p className="max-w-[10rem] truncate text-xs text-ink-500">
                  {entry.targetId ?? ""}
                </p>
              </div>,
              <span key="s" className="block max-w-[8rem] truncate text-xs">
                {entry.siteId ?? "—"}
              </span>,
              <span key="f" className="text-xs">
                {entry.ipAddress ?? "—"}
              </span>,
            ])}
          />
          {result.data.page.hasMore && result.data.page.nextCursor && (
            <div className="flex justify-end border-t border-ink-100 px-5 py-4">
              <a
                href={`/${locale}/admin/audit${queryString({ ...filters, cursor: result.data.page.nextCursor })}`}
                className="rounded-md border border-ink-200 px-4 py-2 text-sm font-medium text-ink-700 hover:bg-ink-50"
              >
                Older entries
              </a>
            </div>
          )}
        </Panel>
      )}
    </main>
  );
}
