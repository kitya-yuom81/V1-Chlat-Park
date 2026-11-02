import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { DateRangeFilter } from "@/components/admin/date-range-filter";
import { MetricCard } from "@/components/admin/metric-card";
import { PageHeader } from "@/components/admin/page-header";
import { EmptyState, ErrorState, WarningBanner } from "@/components/admin/states";
import { failureFromError, type AdminFailure } from "@/lib/admin/errors";
import {
  defaultRange,
  formatNumber,
  formatPercent,
  formatPeriod,
  resolveDateRange,
  todayInput,
} from "@/lib/admin/format";
import { fetchAdoption } from "@/lib/admin/queries";
import type { AdoptionResponse } from "@/lib/admin/types";
import { getAccessToken } from "@/lib/auth/session";

const INPUT_CLASS =
  "h-10 w-full rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-900 outline-none placeholder:text-ink-500 focus:border-ink-500 focus:ring-2 focus:ring-ink-100";

const GRANULARITIES = ["day", "week", "month"] as const;

type Granularity = (typeof GRANULARITIES)[number];

interface AdoptionSearchParams {
  from?: string;
  to?: string;
  siteId?: string;
  ownerId?: string;
  granularity?: string;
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
 * The adoption panel — ADMIN-004 … ADMIN-010.
 *
 * The three identity counts are always shown together: registration is
 * optional, so a console that showed only registered accounts would report a
 * product that looks unused. Every count is of **distinct plates**, and the
 * page says so. No plate list, no digest, and no per-plate row appears
 * anywhere in the payload or on the page.
 */
export default async function AdminAdoptionPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<AdoptionSearchParams>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const query = await searchParams;
  const defaults = defaultRange();
  const fromInput = query.from ?? defaults.from;
  const toInput = query.to ?? defaults.to;
  const range = resolveDateRange(fromInput, toInput);
  const granularity: Granularity = GRANULARITIES.includes(query.granularity as Granularity)
    ? (query.granularity as Granularity)
    : "day";

  const t = await getTranslations({ locale, namespace: "admin.adoption" });
  const common = await getTranslations({ locale, namespace: "admin.common" });
  const errors = await getTranslations({ locale, namespace: "admin.errors" });

  let data: AdoptionResponse | null = null;
  let failure: AdminFailure | null = null;

  if (!range.ok) {
    failure = { key: "validation" };
  } else {
    const token = await getAccessToken();

    if (!token) {
      failure = { key: "sessionRequired" };
    } else {
      try {
        data = await fetchAdoption(
          {
            from: range.range.from,
            to: range.range.to,
            siteId: query.siteId?.trim() || undefined,
            ownerId: query.ownerId?.trim() || undefined,
            granularity,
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
            maxLength={64}
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex min-w-36 flex-col gap-1 text-sm text-ink-700">
          {t("granularity")}
          <select name="granularity" defaultValue={granularity} className={INPUT_CLASS}>
            {GRANULARITIES.map((value) => (
              <option key={value} value={value}>
                {t(value)}
              </option>
            ))}
          </select>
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
          <AdoptionPanel data={data} locale={locale} />
        ) : null}
      </div>
    </main>
  );
}

/** The loaded report. */
async function AdoptionPanel({ data, locale }: { data: AdoptionResponse; locale: string }) {
  const t = await getTranslations({ locale, namespace: "admin.adoption" });

  const funnelStages = [
    { key: "sessionsCreated", value: data.funnel.sessionsCreated },
    { key: "claimsIssued", value: data.funnel.claimsIssued },
    { key: "ticketsIssued", value: data.funnel.ticketsIssued },
    { key: "sessionsCompleted", value: data.funnel.sessionsCompleted },
  ] as const;

  const maxSessions = Math.max(...data.monthlyTrend.map((row) => row.sessions), 1);

  return (
    <div className="space-y-8">
      {data.digestContinuity === "broken" ? (
        <WarningBanner title={t("digestBrokenTitle")}>
          <p>{t("digestBrokenBody")}</p>
        </WarningBanner>
      ) : null}

      <section aria-labelledby="adoption-summary">
        <h2 id="adoption-summary" className="text-lg font-semibold text-ink-900">
          {t("title")}
        </h2>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label={t("registered")}
            value={formatNumber(data.registeredUserCount, locale)}
            note={t("registeredNote")}
          />
          <MetricCard
            label={t("guests")}
            value={formatNumber(data.distinctGuestCount, locale)}
            note={t("guestsNote")}
            emphasis
          />
          <MetricCard
            label={t("active")}
            value={formatNumber(data.activeUserCount, locale)}
            note={t("activeNote")}
          />
          <MetricCard
            label={t("repeat")}
            value={formatPercent(data.repeatRate, locale)}
            note={t("repeatNote", { count: formatNumber(data.repeatPlateCount, locale) })}
            tone="positive"
          />
        </div>
      </section>

      <section className="surface rounded-lg p-5">
        <h2 className="text-lg font-semibold text-ink-900">{t("funnelTitle")}</h2>
        <p className="mt-1 text-sm text-ink-600">{t("funnelDescription")}</p>

        <div className="mt-5 space-y-4">
          {funnelStages.map((stage) => {
            const width =
              data.funnel.sessionsCreated > 0
                ? Math.round((stage.value / data.funnel.sessionsCreated) * 100)
                : 0;

            return (
              <div key={stage.key}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                  <span className="text-ink-700">{t(stage.key)}</span>
                  <span className="font-semibold tabular-nums text-ink-950">
                    {formatNumber(stage.value, locale)}
                  </span>
                </div>
                <div className="mt-1 h-2 w-full rounded bg-ink-100" aria-hidden="true">
                  <div
                    className="h-2 rounded bg-accent-600"
                    style={{ width: `${Math.max(width, valueWidth(stage.value))}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <MetricCard
            label={t("claimRate")}
            value={formatPercent(data.funnel.claimRate, locale)}
            note={t("funnelDescription")}
            tone="positive"
          />
          <MetricCard
            label={t("completionRate")}
            value={formatPercent(data.funnel.completionRate, locale)}
            note={t("funnelDescription")}
          />
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2">
        <article className="surface rounded-lg p-5">
          <h2 className="text-lg font-semibold text-ink-900">{t("registeredVsGuest")}</h2>
          <dl className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <dt className="text-sm text-ink-600">{t("registeredSessions")}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-ink-950">
                {formatNumber(data.registeredVsGuest.registeredSessions, locale)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-ink-600">{t("guestSessions")}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums text-ink-950">
                {formatNumber(data.registeredVsGuest.guestSessions, locale)}
              </dd>
            </div>
          </dl>
        </article>

        <article className="surface rounded-lg p-5">
          <h2 className="text-lg font-semibold text-ink-900">{t("monthlyTrend")}</h2>

          {data.monthlyTrend.length === 0 ? (
            <EmptyState title={t("noData")} message={t("noDataHint")} />
          ) : (
            <div className="mt-4 space-y-3">
              {data.monthlyTrend.map((row) => (
                <div key={row.period}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                    <span className="text-ink-700">{formatPeriod(row.period, locale)}</span>
                    <span className="tabular-nums text-ink-900">
                      {formatNumber(row.sessions, locale)} {t("sessions")}
                      <span className="ml-2 text-xs text-ink-500">
                        +{formatNumber(row.newDistinctPlates, locale)} {t("newPlates")}
                      </span>
                    </span>
                  </div>
                  <div className="mt-1 h-2 w-full rounded bg-ink-100" aria-hidden="true">
                    <div
                      className="h-2 rounded bg-ink-500"
                      style={{
                        width: `${Math.max(Math.round((row.sessions / maxSessions) * 100), 1)}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </article>
      </section>

      <section className="surface overflow-hidden rounded-lg">
        <div className="border-b border-ink-100 px-5 py-4">
          <h2 className="text-lg font-semibold text-ink-900">{t("bySite")}</h2>
        </div>

        {data.bySite.length === 0 ? (
          <EmptyState title={t("noData")} message={t("noDataHint")} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1120px] text-left text-sm">
              <caption className="sr-only">{t("bySite")}</caption>
              <thead className="bg-ink-50">
                <tr>
                  <Th>{t("site")}</Th>
                  <Th>{t("owner")}</Th>
                  <Th>{t("sessionsCreated")}</Th>
                  <Th>{t("ticketsIssued")}</Th>
                  <Th>{t("sessionsCompleted")}</Th>
                  <Th>{t("registered")}</Th>
                  <Th>{t("guests")}</Th>
                  <Th>{t("active")}</Th>
                  <Th>{t("claimRate")}</Th>
                  <Th>{t("completionRate")}</Th>
                  <Th>{t("repeatRate")}</Th>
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
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.sessionsCreated, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.ticketsIssued, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.sessionsCompleted, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.registeredUserCount, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-900">
                      {formatNumber(row.distinctGuestCount, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.activeUserCount, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatPercent(row.claimRate, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatPercent(row.completionRate, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatPercent(row.repeatRate, locale)}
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
            <table className="w-full min-w-[1060px] text-left text-sm">
              <caption className="sr-only">{t("byOwner")}</caption>
              <thead className="bg-ink-50">
                <tr>
                  <Th>{t("owner")}</Th>
                  <Th>{t("sites")}</Th>
                  <Th>{t("sessionsCreated")}</Th>
                  <Th>{t("ticketsIssued")}</Th>
                  <Th>{t("sessionsCompleted")}</Th>
                  <Th>{t("registered")}</Th>
                  <Th>{t("guests")}</Th>
                  <Th>{t("active")}</Th>
                  <Th>{t("claimRate")}</Th>
                  <Th>{t("completionRate")}</Th>
                  <Th>{t("repeatRate")}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {data.byOwner.map((row) => (
                  <tr key={row.ownerId} className="hover:bg-ink-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink-900">{row.ownerName}</p>
                      <p className="font-mono text-xs text-ink-500">{row.ownerId}</p>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.siteCount, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.sessionsCreated, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.ticketsIssued, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.sessionsCompleted, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.registeredUserCount, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-900">
                      {formatNumber(row.distinctGuestCount, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatNumber(row.activeUserCount, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatPercent(row.claimRate, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatPercent(row.completionRate, locale)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-ink-700">
                      {formatPercent(row.repeatRate, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="max-w-3xl text-xs leading-relaxed text-ink-500">{t("privacyNote")}</p>
    </div>
  );
}

/** Never let a zero-width bar look like a missing one. */
function valueWidth(value: number): number {
  return value > 0 ? 1 : 0;
}
