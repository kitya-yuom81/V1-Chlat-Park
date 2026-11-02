import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { AuditExportForm } from "@/components/admin/audit-export-form";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/pagination";
import { EmptyState, ErrorState } from "@/components/admin/states";
import { StatusBadge } from "@/components/admin/status-badge";
import { failureFromError, type AdminFailure } from "@/lib/admin/errors";
import { defaultRange, formatDateTime, resolveDateRange, todayInput } from "@/lib/admin/format";
import { fetchAudit } from "@/lib/admin/queries";
import {
  AUDIT_ACTIONS,
  AUDIT_OUTCOMES,
  type AuditOutcome,
  type AuditResponse,
} from "@/lib/admin/types";
import { getAccessToken } from "@/lib/auth/session";
import { Link } from "@/lib/i18n/navigation";

const INPUT_CLASS =
  "h-10 w-full rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-900 outline-none placeholder:text-ink-500 focus:border-ink-500 focus:ring-2 focus:ring-ink-100";

const PAGE_SIZES = [10, 20, 50, 100] as const;

interface AuditSearchParams {
  from?: string;
  to?: string;
  action?: string;
  outcome?: string;
  actorUserId?: string;
  siteId?: string;
  targetType?: string;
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
 * The platform audit viewer — ADMIN-013.
 *
 * The viewer reads; the export is a separate action with its own permission
 * pair (`platform.audit.read` **and** `platform.audit.export`) and its own rate
 * limit and size bound. Both are the API's to enforce — the console renders the
 * filter, the table and the short-lived download link, and never fetches the
 * file itself.
 *
 * No ticket token, claim token or raw plate appears in an audit row, and this
 * page never asks for one.
 */
export default async function AdminAuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<AuditSearchParams>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const query = await searchParams;
  const defaults = defaultRange(new Date(), 7);
  const fromInput = query.from ?? defaults.from;
  const toInput = query.to ?? defaults.to;
  const range = resolveDateRange(fromInput, toInput);

  const action = AUDIT_ACTIONS.includes(query.action as (typeof AUDIT_ACTIONS)[number])
    ? (query.action as (typeof AUDIT_ACTIONS)[number])
    : undefined;
  const outcome = AUDIT_OUTCOMES.includes(query.outcome as AuditOutcome)
    ? (query.outcome as AuditOutcome)
    : undefined;
  const actorUserId = (query.actorUserId ?? "").trim().slice(0, 64) || undefined;
  const siteId = (query.siteId ?? "").trim().slice(0, 64) || undefined;
  const targetType = (query.targetType ?? "").trim().slice(0, 120) || undefined;
  const cursor = query.cursor?.trim() || undefined;
  const requestedLimit = Number(query.limit ?? 50);
  const limit = Number.isInteger(requestedLimit)
    ? Math.min(100, Math.max(1, requestedLimit))
    : 50;

  const t = await getTranslations({ locale, namespace: "admin.audit" });
  const common = await getTranslations({ locale, namespace: "admin.common" });
  const errors = await getTranslations({ locale, namespace: "admin.errors" });

  let data: AuditResponse | null = null;
  let failure: AdminFailure | null = null;

  if (!range.ok) {
    failure = { key: "validation" };
  } else {
    const token = await getAccessToken();

    if (!token) {
      failure = { key: "sessionRequired" };
    } else {
      try {
        data = await fetchAudit(
          {
            from: range.range.from,
            to: range.range.to,
            action,
            outcome,
            actorUserId,
            siteId,
            targetType,
            cursor,
            limit,
          },
          token,
        );
      } catch (error) {
        failure = failureFromError(error);
      }
    }
  }

  const rangeMessage = !range.ok
    ? common(range.error === "tooLong" ? "dateRangeTooLong" : "dateRangeInvalid")
    : null;

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <section className="surface mt-6 rounded-lg p-5">
        <h2 className="text-lg font-semibold text-ink-900">{t("filtersTitle")}</h2>
        <p className="mt-1 text-sm text-ink-600">{t("rangeHelp")}</p>

        <form method="get" className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-sm text-ink-700">
            {common("from")}
            <input
              type="date"
              name="from"
              defaultValue={fromInput}
              max={toInput || todayInput()}
              className={INPUT_CLASS}
            />
          </label>

          <label className="flex flex-col gap-1 text-sm text-ink-700">
            {common("to")}
            <input
              type="date"
              name="to"
              defaultValue={toInput}
              min={fromInput || undefined}
              max={todayInput()}
              className={INPUT_CLASS}
            />
          </label>

          <label className="flex flex-col gap-1 text-sm text-ink-700">
            {t("action")}
            <select name="action" defaultValue={action ?? ""} className={INPUT_CLASS}>
              <option value="">{t("allActions")}</option>
              {AUDIT_ACTIONS.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm text-ink-700">
            {t("outcome")}
            <select name="outcome" defaultValue={outcome ?? ""} className={INPUT_CLASS}>
              <option value="">{t("allOutcomes")}</option>
              {AUDIT_OUTCOMES.map((value) => (
                <option key={value} value={value}>
                  {value.charAt(0) + value.slice(1).toLowerCase()}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm text-ink-700">
            {t("actorUserId")}
            <input
              type="text"
              name="actorUserId"
              defaultValue={actorUserId ?? ""}
              maxLength={64}
              placeholder={t("actorPlaceholder")}
              className={INPUT_CLASS}
            />
          </label>

          <label className="flex flex-col gap-1 text-sm text-ink-700">
            {t("siteId")}
            <input
              type="text"
              name="siteId"
              defaultValue={siteId ?? ""}
              maxLength={64}
              placeholder={t("sitePlaceholder")}
              className={INPUT_CLASS}
            />
          </label>

          <label className="flex flex-col gap-1 text-sm text-ink-700">
            {t("targetType")}
            <input
              type="text"
              name="targetType"
              defaultValue={targetType ?? ""}
              maxLength={120}
              placeholder={t("targetTypePlaceholder")}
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

          <div className="flex items-end gap-2 sm:col-span-2 lg:col-span-4">
            <button type="submit" className="btn btn-primary h-10">
              {common("apply")}
            </button>
            <Link href="/admin/audit" className="btn btn-secondary h-10 text-sm">
              {common("reset")}
            </Link>
          </div>
        </form>
      </section>

      <section className="surface mt-6 overflow-hidden rounded-lg">
        <div className="border-b border-ink-100 px-5 py-4">
          <h2 className="text-lg font-semibold text-ink-900">{t("directory")}</h2>
        </div>

        {rangeMessage ? (
          <div className="p-5">
            <ErrorState title={t("errorTitle")} message={rangeMessage} />
          </div>
        ) : failure ? (
          <div className="p-5">
            <ErrorState
              title={t("errorTitle")}
              message={errors(failure.key)}
              details={failure.details}
              requestId={failure.requestId}
              requestIdLabel={common("requestId")}
            />
          </div>
        ) : !data || data.entries.length === 0 ? (
          <EmptyState title={t("empty")} message={t("emptyHint")} />
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-left text-sm">
                <caption className="sr-only">{t("directory")}</caption>
                <thead className="bg-ink-50">
                  <tr>
                    <Th>{t("timestamp")}</Th>
                    <Th>{t("action")}</Th>
                    <Th>{t("outcome")}</Th>
                    <Th>{t("actor")}</Th>
                    <Th>{t("target")}</Th>
                    <Th>{t("site")}</Th>
                    <Th>{t("requestId")}</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ink-100">
                  {data.entries.map((entry) => (
                    <tr key={entry.id} className="align-top hover:bg-ink-50">
                      <td className="whitespace-nowrap px-4 py-4 text-ink-600">
                        {formatDateTime(entry.createdAt, locale)}
                      </td>
                      <td className="px-4 py-4">
                        <p className="font-medium text-ink-900">{entry.action}</p>
                        <p className="mt-0.5 text-xs text-ink-500">
                          {entry.scope?.kind ?? common("notAvailable")}
                        </p>
                      </td>
                      <td className="px-4 py-4">
                        <OutcomeBadge outcome={entry.outcome} />
                      </td>
                      <td className="px-4 py-4">
                        <p className="text-ink-900">{entry.actorRole ?? common("notAvailable")}</p>
                        <p className="mt-0.5 break-all font-mono text-xs text-ink-500">
                          {entry.actorUserId ?? common("notAvailable")}
                        </p>
                      </td>
                      <td className="px-4 py-4">
                        <p className="text-ink-900">
                          {entry.targetType ?? common("notAvailable")}
                        </p>
                        <p className="mt-0.5 break-all font-mono text-xs text-ink-500">
                          {entry.targetId ?? common("notAvailable")}
                        </p>
                      </td>
                      <td className="break-all px-4 py-4 font-mono text-xs text-ink-600">
                        {entry.siteId ?? common("notAvailable")}
                      </td>
                      <td className="break-all px-4 py-4 font-mono text-xs text-ink-600">
                        {entry.requestId ?? common("notAvailable")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              pathname="/admin/audit"
              query={{
                from: fromInput,
                to: toInput,
                action,
                outcome,
                actorUserId,
                siteId,
                targetType,
                limit,
              }}
              nextCursor={data.page.nextCursor}
              hasMore={data.page.hasMore}
              label={common("nextPage")}
            />
          </>
        )}
      </section>

      <section className="surface mt-6 rounded-lg p-5">
        <h2 className="text-lg font-semibold text-ink-900">{t("exportTitle")}</h2>
        <AuditExportForm from={fromInput} to={toInput} max={todayInput()} />
      </section>

      <section className="mt-6 rounded-lg border border-ink-200 p-4 text-sm text-ink-600">
        <h2 className="font-semibold text-ink-900">{t("privacyTitle")}</h2>
        <p className="mt-1">{t("privacy")}</p>
      </section>
    </main>
  );
}

/**
 * The outcome badge.
 *
 * `SUCCESS`, `FAILURE` and `DENIED` are the API's three outcomes. The tone is
 * presentation only; the text is the API's value, so a new outcome can never be
 * silently relabelled.
 */
function OutcomeBadge({ outcome }: { outcome: AuditOutcome }) {
  const tone = outcome === "SUCCESS" ? "success" : outcome === "DENIED" ? "warning" : "danger";

  return (
    <StatusBadge
      label={outcome.charAt(0) + outcome.slice(1).toLowerCase()}
      tone={tone}
    />
  );
}
