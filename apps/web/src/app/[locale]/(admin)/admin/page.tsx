import type { AdminAdoption, AdminRevenue } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import {
  AdminForbidden,
  AdminUnavailable,
  ErrorNotice,
  PageHeader,
  StatCard,
} from "@/components/admin/ui";
import { formatCount, formatMoney, formatPercent } from "@/lib/admin/format";
import { adminGet, requireAdmin } from "@/lib/admin/server";
import { Link } from "@/lib/i18n/navigation";

/**
 * The super-admin dashboard: the last 30 days at a glance — money from
 * `GET /admin/revenue`, use from `GET /admin/adoption` — with links to the
 * full pages.
 *
 * Two rules: exempt and voided money are never netted into "collected", and
 * no plate is ever shown (the API returns aggregates only).
 */
export default async function AdminDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "admin.dashboard" });
  const path = `/${locale}/admin`;

  const access = await requireAdmin(locale, path);
  if (access.kind === "forbidden") return <AdminForbidden locale={locale} />;
  if (access.kind === "unavailable") return <AdminUnavailable retryHref={path} />;

  const [revenue, adoption] = await Promise.all([
    adminGet<AdminRevenue>(access.token, locale, `/${locale}/admin`, "/admin/revenue"),
    adminGet<AdminAdoption>(access.token, locale, `/${locale}/admin`, "/admin/adoption"),
  ]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />

      <section className="mt-8">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold text-ink-900">{t("revenue")}</h2>
          <Link href="/admin/revenue" className="text-sm text-ink-600 underline">
            {t("details")}
          </Link>
        </div>
        {!revenue.ok ? (
          <ErrorNotice error={revenue.error} title={t("loadFailed")} retryHref={path} />
        ) : revenue.data.totals.length === 0 ? (
          <p className="surface mt-3 rounded-lg p-5 text-sm text-ink-600">{t("noPayments")}</p>
        ) : (
          revenue.data.totals.map((total) => (
            <div key={total.currency} className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <StatCard
                label={t("collected")}
                value={formatMoney(total.collectedMinor, total.currency, locale)}
              />
              <StatCard
                label={t("exempt")}
                value={formatMoney(total.exemptMinor, total.currency, locale)}
              />
              <StatCard
                label={t("voided")}
                value={formatMoney(total.voidedMinor, total.currency, locale)}
              />
              <StatCard label={t("failed")} value={formatCount(total.failedCount, locale)} />
              <StatCard
                label={t("uncollected")}
                value={formatMoney(total.uncollectedMinor, total.currency, locale)}
              />
            </div>
          ))
        )}
        <p className="mt-3 text-xs text-ink-400">{t("noRawPlates")}</p>
      </section>

      <section className="mt-10">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold text-ink-900">{t("adoption")}</h2>
          <Link href="/admin/adoption" className="text-sm text-ink-600 underline">
            {t("details")}
          </Link>
        </div>
        {!adoption.ok ? (
          <ErrorNotice error={adoption.error} title={t("loadFailed")} retryHref={path} />
        ) : (
          <>
            {adoption.data.funnel.sessionsCreated === 0 && (
              <p className="surface mt-3 rounded-lg p-5 text-sm text-ink-600">{t("noSessions")}</p>
            )}
            <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard
                label={t("registeredUsers")}
                value={formatCount(adoption.data.registeredUserCount, locale)}
              />
              <StatCard
                label={t("distinctGuests")}
                value={formatCount(adoption.data.distinctGuestCount, locale)}
              />
              <StatCard
                label={t("activeUsers")}
                value={formatCount(adoption.data.activeUserCount, locale)}
              />
              <StatCard
                label={t("repeatRate")}
                value={formatPercent(adoption.data.repeatRate, locale)}
              />
              <StatCard
                label={t("sessionsCreated")}
                value={formatCount(adoption.data.funnel.sessionsCreated, locale)}
              />
              <StatCard
                label={t("checkInRate")}
                value={formatPercent(adoption.data.funnel.checkInRate, locale)}
              />
              <StatCard
                label={t("completionRate")}
                value={formatPercent(adoption.data.funnel.completionRate, locale)}
              />
              <StatCard
                label={t("pendingRegistrations")}
                value={formatCount(adoption.data.registrations.pending, locale)}
              />
            </div>
          </>
        )}
      </section>

      <p className="mt-10 text-xs text-ink-500">{t("periodNote")}</p>
    </main>
  );
}
