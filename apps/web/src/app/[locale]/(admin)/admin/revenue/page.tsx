import type { AdminRevenue } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PeriodFilter } from "@/components/admin/period-filter";
import {
  AdminForbidden,
  AdminUnavailable,
  DataTable,
  EmptyState,
  ErrorNotice,
  FilterProblem,
  Notice,
  PageHeader,
  Panel,
  SectionHeading,
  StatCard,
} from "@/components/admin/ui";
import {
  formatCount,
  formatDate,
  formatMoney,
  formatPercent,
  periodFromDates,
} from "@/lib/admin/format";
import { periodProblem } from "@/lib/admin/period";
import { adminGet, queryString, requireAdmin } from "@/lib/admin/server";

/**
 * Revenue (docs/admin-api-contract.md §2), from `GET /admin/revenue`.
 *
 * The rules the page keeps: exempt and voided money are their own figures,
 * never netted into "collected"; uncaptured payments raise a warning; and two
 * currencies are never added together — every block is per currency.
 */
export default async function AdminRevenuePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const te = await getTranslations({ locale, namespace: "admin.empty" });
  const t = await getTranslations({ locale, namespace: "admin.eyebrows" });
  const { from, to } = await searchParams;
  const base = `/${locale}/admin/revenue`;
  const path = `${base}${queryString({ from, to })}`;

  const access = await requireAdmin(locale, path);
  if (access.kind === "forbidden") return <AdminForbidden locale={locale} />;
  if (access.kind === "unavailable") return <AdminUnavailable retryHref={path} />;

  // A hand-edited address with a bad period is answered here, in the
  // reader's language, without asking the API.
  const problem = periodProblem(from, to);
  const result = problem
    ? null
    : await adminGet<AdminRevenue>(
        access.token,
        locale,
        path,
        "/admin/revenue",
        periodFromDates(from, to),
      );

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow={t("revenue")}
        title="Revenue"
        subtitle="Platform-wide revenue and payment exceptions."
      />

      <PeriodFilter action={base} from={from ?? ""} to={to ?? ""} />

      {problem ? (
        <FilterProblem problem={problem} resetHref={base} />
      ) : !result?.ok ? (
        result && <ErrorNotice error={result.error} retryHref={path} resetHref={base} />
      ) : (
        <RevenueBody
          data={result.data}
          locale={locale}
          empty={{
            title: te("revenueTitle"),
            body: te("revenueBody"),
            action: from || to ? { href: base, label: te("widenPeriod") } : undefined,
          }}
        />
      )}
    </main>
  );
}

function RevenueBody({
  data,
  locale,
  empty,
}: {
  data: AdminRevenue;
  locale: string;
  empty: { title: string; body: string; action?: { href: string; label: string } };
}) {
  const money = (minor: number, currency: string) => formatMoney(minor, currency, locale);

  return (
    <>
      <p className="mt-4 text-sm text-ink-600">
        {formatDate(data.from, locale)} –{" "}
        {formatDate(new Date(new Date(data.to).getTime() - 1), locale)}
      </p>

      {/* A period with no money at all is one message, not three empty tables. */}
      {data.totals.length === 0 && (
        <EmptyState title={empty.title} body={empty.body} action={empty.action} />
      )}
      {data.totals.length > 0 && (
        <>
          {data.totals.map((total) => (
            <section key={total.currency} className="mt-8">
              <SectionHeading title={`Summary · ${total.currency}`} />

              {total.uncapturedPaymentCount > 0 && (
                <Notice>
                  {formatCount(total.uncapturedPaymentCount, locale)} payment(s) worth{" "}
                  {money(total.uncapturedMinor, total.currency)} were started but not captured —
                  mostly KHQR payments not paid yet. They are not in “Collected”.
                </Notice>
              )}

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <StatCard
                  label="Collected"
                  value={money(total.collectedMinor, total.currency)}
                  note="Payments captured in the period"
                />
                <StatCard
                  label="Exempt"
                  value={money(total.exemptMinor, total.currency)}
                  note={`Not revenue · ${formatPercent(total.exemptRatio, locale)} of gross`}
                />
                <StatCard
                  label="Voided"
                  value={money(total.voidedMinor, total.currency)}
                  note={`Corrections · ${formatPercent(total.voidedRatio, locale)} of gross`}
                />
                <StatCard
                  label="Failed payments"
                  value={formatCount(total.failedCount, locale)}
                  note="A count, not money"
                />
                <StatCard
                  label="Uncollected"
                  value={money(total.uncollectedMinor, total.currency)}
                  note={`${formatCount(total.uncollectedSessionCount, locale)} completed session(s) with no payment`}
                  tone={total.uncollectedSessionCount > 0 ? "warning" : "default"}
                />
              </div>
            </section>
          ))}

          <Panel title="By site">
            <DataTable
              headers={["Site", "Owner", "Collected", "Exempt", "Voided", "Failed", "Uncollected"]}
              empty="No site had payments in this period."
              rows={data.bySite.map((row) => [
                <span key="s" className="font-medium text-ink-900">
                  {row.siteName}
                </span>,
                row.ownerName,
                money(row.collectedMinor, row.currency),
                money(row.exemptMinor, row.currency),
                money(row.voidedMinor, row.currency),
                formatCount(row.failedCount, locale),
                money(row.uncollectedMinor, row.currency),
              ])}
            />
          </Panel>

          <Panel title="By owner">
            <DataTable
              headers={["Owner", "Sites", "Collected", "Exempt", "Voided", "Failed", "Uncollected"]}
              empty="No owner had payments in this period."
              rows={data.byOwner.map((row) => [
                <span key="o" className="font-medium text-ink-900">
                  {row.ownerName}
                </span>,
                formatCount(row.siteCount, locale),
                money(row.collectedMinor, row.currency),
                money(row.exemptMinor, row.currency),
                money(row.voidedMinor, row.currency),
                formatCount(row.failedCount, locale),
                money(row.uncollectedMinor, row.currency),
              ])}
            />
          </Panel>

          <Panel title="By day" description="Days with any payment, in Phnom Penh time.">
            <DataTable
              headers={["Day", "Collected", "Exempt", "Voided", "Failed"]}
              empty="No payments in this period."
              rows={data.timeSeries.map((row) => [
                row.period,
                money(row.collectedMinor, row.currency),
                money(row.exemptMinor, row.currency),
                money(row.voidedMinor, row.currency),
                formatCount(row.failedCount, locale),
              ])}
            />
          </Panel>
        </>
      )}
    </>
  );
}
