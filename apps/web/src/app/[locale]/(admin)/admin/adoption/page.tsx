import type { AdminAdoption } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { PeriodFilter } from "@/components/admin/period-filter";
import {
  AdminForbidden,
  AdminUnavailable,
  DataTable,
  EmptyState,
  ErrorNotice,
  FilterProblem,
  PageHeader,
  Panel,
  StatCard,
} from "@/components/admin/ui";
import { formatCount, formatDate, formatPercent, periodFromDates } from "@/lib/admin/format";
import { periodProblem } from "@/lib/admin/period";
import { adminGet, queryString, requireAdmin } from "@/lib/admin/server";

const GRANULARITIES = ["day", "week", "month"] as const;
type Granularity = (typeof GRANULARITIES)[number];

/**
 * Adoption (docs/admin-api-contract.md §3), from `GET /admin/adoption`.
 *
 * Aggregates only. "Distinct plates" counts motorcycles, not people, and the
 * page says so; the three counts (members, guest plates, all plates) are
 * always shown together, because most use is by guests.
 */
export default async function AdminAdoptionPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ from?: string; to?: string; granularity?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tp = await getTranslations({ locale, namespace: "admin.period" });
  const te = await getTranslations({ locale, namespace: "admin.empty" });
  const t = await getTranslations({ locale, namespace: "admin.eyebrows" });
  const { from, to, granularity: requested } = await searchParams;
  const granularity: Granularity = (GRANULARITIES as readonly string[]).includes(requested ?? "")
    ? (requested as Granularity)
    : "day";
  const base = `/${locale}/admin/adoption`;
  const path = `${base}${queryString({ from, to, granularity })}`;

  const access = await requireAdmin(locale, path);
  if (access.kind === "forbidden") return <AdminForbidden locale={locale} />;
  if (access.kind === "unavailable") return <AdminUnavailable retryHref={path} />;

  const problem = periodProblem(from, to);
  const result = problem
    ? null
    : await adminGet<AdminAdoption>(access.token, locale, path, "/admin/adoption", {
        ...periodFromDates(from, to),
        granularity,
      });

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <PageHeader
        eyebrow={t("adoption")}
        title="Adoption"
        subtitle="How the platform is used: members, guests, and the parking funnel."
      />

      <PeriodFilter action={base} from={from ?? ""} to={to ?? ""}>
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          {tp("trendBy")}
          <select
            name="granularity"
            defaultValue={granularity}
            className="rounded-md border border-ink-300 px-3 py-2"
          >
            {GRANULARITIES.map((value) => (
              <option key={value} value={value}>
                {tp(value)}
              </option>
            ))}
          </select>
        </label>
      </PeriodFilter>

      {problem ? (
        <FilterProblem problem={problem} resetHref={base} />
      ) : !result?.ok ? (
        result && <ErrorNotice error={result.error} retryHref={path} resetHref={base} />
      ) : result.data.funnel.sessionsCreated === 0 && result.data.registeredUserCount === 0 ? (
        // Nothing at all happened: one message instead of a page of zeros.
        <EmptyState
          title={te("adoptionTitle")}
          body={te("adoptionBody")}
          action={from || to ? { href: base, label: te("widenPeriod") } : undefined}
        />
      ) : (
        <AdoptionBody data={result.data} locale={locale} />
      )}
    </main>
  );
}

function AdoptionBody({ data, locale }: { data: AdminAdoption; locale: string }) {
  const count = (value: number) => formatCount(value, locale);
  const percent = (value: number) => formatPercent(value, locale);

  return (
    <>
      <p className="mt-4 text-sm text-ink-600">
        {formatDate(data.from, locale)} –{" "}
        {formatDate(new Date(new Date(data.to).getTime() - 1), locale)}
      </p>

      <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Members"
          value={count(data.registeredUserCount)}
          note="Registered, not suspended"
        />
        <StatCard
          label="Distinct guest plates"
          value={count(data.distinctGuestCount)}
          note="Motorcycles, not people"
        />
        <StatCard
          label="Distinct plates (all)"
          value={count(data.activeUserCount)}
          note="Members and guests in the period"
        />
        <StatCard
          label="Repeat rate"
          value={percent(data.repeatRate)}
          note={`${count(data.repeatPlateCount)} plate(s) parked 2 or more times`}
        />
      </section>

      <Panel
        title="Parking funnel"
        description="Created → checked in by a guard → completed at the exit."
      >
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5">
          <StatCard label="Created" value={count(data.funnel.sessionsCreated)} />
          <StatCard label="Checked in" value={count(data.funnel.sessionsCheckedIn)} />
          <StatCard label="Completed" value={count(data.funnel.sessionsCompleted)} />
          <StatCard label="Check-in rate" value={percent(data.funnel.checkInRate)} />
          <StatCard label="Completion rate" value={percent(data.funnel.completionRate)} />
        </div>
      </Panel>

      <div className="grid gap-x-6 lg:grid-cols-2">
        <Panel title="How riders entered">
          <DataTable
            minWidth={320}
            headers={["Entry", "Sessions"]}
            empty="No sessions."
            rows={[
              ["Member SmartPass", count(data.byEntryMethod.smartPass)],
              ["Guest QR", count(data.byEntryMethod.guestQr)],
              ["Typed by a guard", count(data.byEntryMethod.guardManual)],
            ]}
          />
        </Panel>
        <Panel title="Member registrations" description="At the end of the period, all sites.">
          <DataTable
            minWidth={320}
            headers={["Status", "Motorcycles"]}
            empty="No registrations."
            rows={[
              ["Approved", count(data.registrations.approved)],
              ["Waiting for a guard", count(data.registrations.pending)],
              ["Rejected", count(data.registrations.rejected)],
            ]}
          />
        </Panel>
      </div>

      <Panel title="By site">
        <DataTable
          headers={[
            "Site",
            "Owner",
            "Sessions",
            "Completed",
            "Distinct plates",
            "SmartPass",
            "Guest",
          ]}
          empty="No site had sessions in this period."
          rows={data.bySite.map((row) => [
            <span key="s" className="font-medium text-ink-900">
              {row.siteName}
            </span>,
            row.ownerName,
            count(row.sessionsCreated),
            count(row.sessionsCompleted),
            count(row.distinctPlates),
            count(row.smartPassSessions),
            count(row.guestSessions),
          ])}
        />
      </Panel>

      <Panel title="Trend" description="Phnom Penh time. A week starts on Monday.">
        <DataTable
          headers={["Period", "Sessions", "Completed", "Distinct plates"]}
          empty="No sessions in this period."
          rows={data.trend.map((row) => [
            row.period,
            count(row.sessions),
            count(row.sessionsCompleted),
            count(row.distinctPlates),
          ])}
        />
      </Panel>

      {data.digestContinuity === "broken" && (
        <p role="status" className="mt-6 text-sm text-amber-900">
          The plate key was rotated during this period: distinct-plate counts before and after
          cannot be compared.
        </p>
      )}
      <p className="mt-6 text-xs text-ink-500">
        Only aggregates are shown. The API never returns a plate or a plate digest.
      </p>
    </>
  );
}
