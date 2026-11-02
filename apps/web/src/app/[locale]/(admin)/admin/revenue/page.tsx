import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { DateRangeFilter } from "@/components/admin/date-range-filter";
import { MetricCard } from "@/components/admin/metric-card";
import { PageHeader } from "@/components/admin/page-header";
import { EmptyState, ErrorState, WarningBanner } from "@/components/admin/states";
import { failureFromError, type AdminFailure } from "@/lib/admin/errors";
import {
  defaultRange,
  formatMoney,
  formatNumber,
  formatPercent,
  formatPeriod,
  resolveDateRange,
  todayInput,
} from "@/lib/admin/format";
import { fetchRevenue } from "@/lib/admin/queries";
import type { RevenueResponse } from "@/lib/admin/types";
import { getAccessToken } from "@/lib/auth/session";

const INPUT_CLASS =
  "h-10 w-full rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-900 outline-none placeholder:text-ink-500 focus:border-ink-500 focus:ring-2 focus:ring-ink-100";

interface RevenueSearchParams {
  from?: string;
  to?: string;
  siteId?: string;
  ownerId?: string;
  currency?: string;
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
 * The revenue panel — ADMIN-001, ADMIN-002, ADMIN-003.
 *
 * The five figures are separate cards and are never combined. `EXEMPT` is
 * leakage and `VOIDED` is a correction; neither is revenue, and the console
 * has no net-revenue figure anywhere. The per-site and per-owner tables carry
 * their own currency, and nothing is summed across currencies. The uncaptured
 * banner is shown whenever the API reports a recorded-but-uncaptured payment.
 */
export default async function AdminRevenuePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<RevenueSearchParams>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const query = await searchParams;
  const defaults = defaultRange();
  const fromInput = query.from ?? defaults.from;
  const toInput = query.to ?? defaults.to;
  const range = resolveDateRange(fromInput, toInput);

  const t = await getTranslations({ locale, namespace: "admin.revenue" });
  const common = await getTranslations({ locale, namespace: "admin.common" });
  const errors = await getTranslations({ locale, namespace: "admin.errors" });

  let data: RevenueResponse | null = null;
  let failure: AdminFailure | null = null;

  if (!range.ok) {
    failure = { key: "validation" };
  } else {
    const token = await getAccessToken();

    if (!token) {
      failure = { key: "sessionRequired" };
    } else {
      try {
        data = await fetchRevenue(
          {
            from: range.range.from,
            to: range.range.to,
            siteId: query.siteId?.trim() || undefined,
            ownerId: query.ownerId?.trim() || undefined,
            currency: query.currency?.trim().toUpperCase() || undefined,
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

      <DateRangeFilter
        from={fromInput}
        to={toInput}
        max={todayInput()}
        submitLabel={common("apply")}
        helpText={common("dateRangeHelp")}
      >
        <label className="flex min-w-44 flex-col gap-1 text-sm text-ink-700">
          {t("siteId")}
          <input
            type="text"
            name="siteId"
            defaultValue={query.siteId ?? ""}
            placeholder={t("siteIdPlaceholder")}
            maxLength={64}
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex min-w-44 flex-col gap-1 text-sm text-ink-700">
          {t("ownerId")}
          <input
            type="text"
            name="ownerId"
            defaultValue={query.ownerId ?? ""}
            placeholder={t("ownerIdPlaceholder")}
            maxLength={64}
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex min-w-28 flex-col gap-1 text-sm text-ink-700">
          {t("currencyFilter")}
          <input
            type="text"
            name="currency"
            defaultValue={query.currency ?? ""}
            placeholder={t("currencyPlaceholder")}
            maxLength={3}
            className={INPUT_CLASS}
          />
        </label>
      </DateRangeFilter>

      <div className="mt-6">
        {rangeMessage ? (
          <ErrorState title={t("errorTitle")} message={rangeMessage} />
        ) : failure ? (
          <ErrorState
            title={t("errorTitle")}
            message={errors(failure.key)}
            details={failure.details}
            requestId={failure.requestId}
            requestIdLabel={common("requestId")}
          />
        ) : data ? (
          <RevenuePanel data={data} locale={locale} />
        ) : null}
      </div>
    </main>
  );
}

/** The loaded report. */
async function RevenuePanel({ data, locale }: { data: RevenueResponse; locale: string }) {
  const t = await getTranslations({ locale, namespace: "admin.revenue" });
  const common = await getTranslations({ locale, namespace: "admin.common" });

  return (
    <div className="space-y-8">
      {data.uncapturedPaymentCount > 0 ? (
        <WarningBanner title={t("uncapturedTitle")}>
          <p>
            {t("uncapturedBody", {
              count: formatNumber(data.uncapturedPaymentCount, locale),
              amount: formatMoney(data.uncapturedMinor, data.currency, locale),
            })}
          </p>
        </WarningBanner>
      ) : null}

      <section aria-labelledby="revenue-summary">
        <h2 id="revenue-summary" className="text-lg font-semibold text-ink-900">
          {t("title")}
        </h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <MetricCard
            label={t("collected")}
            value={formatMoney(data.collectedMinor, data.currency, locale)}
            note={t("collectedNote")}
            tone="positive"
            emphasis
          />
          <MetricCard
            label={t("exempt")}
            value={formatMoney(data.exemptMinor, data.currency, locale)}
            note={`${t("exemptNote")} ${t("exemptRatio")}: ${formatPercent(data.exemptRatio, locale)}`}
            tone="warning"
          />
          <MetricCard
            label={t("voided")}
            value={formatMoney(data.voidedMinor, data.currency, locale)}
            note={`${t("voidedNote")} ${t("voidedRatio")}: ${formatPercent(data.voidedRatio, locale)}`}
            tone="danger"
          />
          <MetricCard
            label={t("failed")}
            value={formatNumber(data.failedCount, locale)}
            note={t("failedNote")}
          />
          <MetricCard
            label={t("uncollected")}
            value={formatMoney(data.uncollectedMinor, data.currency, locale)}
            note={t("uncollectedNote", {
              count: formatNumber(data.uncollectedSessionCount, locale),
            })}
          />
        </div>

        <p className="mt-3 text-xs text-ink-500">{common("currencyNote")}</p>
      </section>

      <section className="surface overflow-hidden rounded-lg">
        <div className="border-b border-ink-100 px-5 py-4">
          <h2 className="text-lg font-semibold text-ink-900">{t("bySite")}</h2>
        </div>

        {data.bySite.length === 0 ? (
          <EmptyState title={t("noData")} message={t("noDataHint")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[960px] text-left text-sm">
              <caption className="sr-only">{t("bySite")}</caption>
              <thead className="bg-ink-50">
                <tr>
                  <Th>{t("site")}</Th>
                  <Th>{t("owner")}</Th>
                  <Th>{t("currency")}</Th>
                  <Th>{t("collectedShort")}</Th>
                  <Th>{t("exemptShort")}</Th>
                  <Th>{t("voidedShort")}</Th>
                  <Th>{t("failedShort")}</Th>
                  <Th>{t("uncollectedShort")}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {data.bySite.map((row) => (
                  <tr key={row.siteId} className="hover:bg-ink-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink-900">{row.siteName}</p>
                      <p className="font-mono text-xs text-ink-500">{row.siteId}</p>
                    </td>
                    <td className="px-4 py-3 text-ink-700">{row.ownerName}</td>
                    <td className="px-4 py-3 text-ink-700">{row.currency}</td>
                    <td className="px-4 py-3 tabular-nums text-ink-900">
                      {formatMoney(row.collectedMinor, row.currency, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatMoney(row.exemptMinor, row.currency, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatMoney(row.voidedMinor, row.currency, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.failedCount, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatMoney(row.uncollectedMinor, row.currency, locale)}
                      <span className="ml-1 text-xs text-ink-500">
                        ({formatNumber(row.uncollectedSessionCount, locale)})
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="surface overflow-hidden rounded-lg">
        <div className="border-b border-ink-100 px-5 py-4">
          <h2 className="text-lg font-semibold text-ink-900">{t("byOwner")}</h2>
        </div>

        {data.byOwner.length === 0 ? (
          <EmptyState title={t("noData")} message={t("noDataHint")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-left text-sm">
              <caption className="sr-only">{t("byOwner")}</caption>
              <thead className="bg-ink-50">
                <tr>
                  <Th>{t("owner")}</Th>
                  <Th>{t("currency")}</Th>
                  <Th>{t("collectedShort")}</Th>
                  <Th>{t("exemptShort")}</Th>
                  <Th>{t("voidedShort")}</Th>
                  <Th>{t("failedShort")}</Th>
                  <Th>{t("uncollectedShort")}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {data.byOwner.map((row) => (
                  <tr key={`${row.ownerId}-${row.currency}`} className="hover:bg-ink-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink-900">{row.ownerName}</p>
                      <p className="font-mono text-xs text-ink-500">
                        {row.ownerId} · {row.siteCount} {t("site")}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-ink-700">{row.currency}</td>
                    <td className="px-4 py-3 tabular-nums text-ink-900">
                      {formatMoney(row.collectedMinor, row.currency, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatMoney(row.exemptMinor, row.currency, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatMoney(row.voidedMinor, row.currency, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.failedCount, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatMoney(row.uncollectedMinor, row.currency, locale)}
                      <span className="ml-1 text-xs text-ink-500">
                        ({formatNumber(row.uncollectedSessionCount, locale)})
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="surface overflow-hidden rounded-lg">
        <div className="border-b border-ink-100 px-5 py-4">
          <h2 className="text-lg font-semibold text-ink-900">{t("timeSeries")}</h2>
        </div>

        {data.timeSeries.length === 0 ? (
          <EmptyState title={t("noData")} message={t("noDataHint")} />
        ) : (
          <div className="space-y-4 p-5">
            {data.timeSeries.map((row) => {
              const max = Math.max(...data.timeSeries.map((r) => r.collectedMinor), 1);
              const width = Math.round((row.collectedMinor / max) * 100);

              return (
                <div key={row.period}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span className="font-medium text-ink-800">
                      {formatPeriod(row.period, locale)}
                    </span>
                    <span className="tabular-nums text-ink-900">
                      {formatMoney(row.collectedMinor, data.currency, locale)}
                      <span className="ml-3 text-xs text-ink-500">
                        {t("exemptShort")} {formatMoney(row.exemptMinor, data.currency, locale)} ·{" "}
                        {t("voidedShort")} {formatMoney(row.voidedMinor, data.currency, locale)}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full rounded bg-ink-100" aria-hidden="true">
                    <div
                      className="h-2 rounded bg-accent-600"
                      style={{ width: `${Math.max(width, 1)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
