import { getTranslations, setRequestLocale } from "next-intl/server";

import { PageHeader } from "@/components/admin/page-header";
import { Link } from "@/lib/i18n/navigation";

/**
 * The console index.
 *
 * The four panels are the spec's four surfaces (specs/features/admin-console/
 * design.md §1). The index links to each rather than duplicating their
 * queries: a summary on the index would be a second, quieter copy of the
 * revenue and adoption panels, and the two would eventually disagree.
 */
const PANELS = [
  {
    title: "panelRevenue",
    description: "revenueDescription",
    href: "/admin/revenue",
    cta: "openRevenue",
  },
  {
    title: "panelAdoption",
    description: "adoptionDescription",
    href: "/admin/adoption",
    cta: "openAdoption",
  },
  {
    title: "panelManagement",
    description: "managementDescription",
    href: "/admin/sites",
    cta: "openSites",
  },
  {
    title: "panelAudit",
    description: "auditDescription",
    href: "/admin/audit",
    cta: "openAudit",
  },
] as const;

export default async function AdminDashboardPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: "admin.dashboard" });

  return (
    <main className="mx-auto max-w-6xl px-4 py-10">
      <PageHeader title={t("title")} subtitle={t("intro")} />

      <section className="mt-8 grid gap-4 sm:grid-cols-2">
        {PANELS.map((panel) => (
          <Link
            key={panel.href}
            href={panel.href}
            className="surface block rounded-lg p-6 transition hover:border-ink-400"
          >
            <h2 className="text-lg font-semibold text-ink-950">{t(panel.title)}</h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-600">{t(panel.description)}</p>
            <span className="mt-4 inline-block text-sm font-medium text-accent-700">
              {t(panel.cta)} →
            </span>
          </Link>
        ))}
      </section>

      <section className="mt-8 grid gap-3 sm:grid-cols-3">
        <Link href="/admin/owners" className="btn btn-secondary h-10 text-sm">
          {t("openOwners")}
        </Link>
        <Link href="/admin/users" className="btn btn-secondary h-10 text-sm">
          {t("openUsers")}
        </Link>
        <Link href="/admin/sites" className="btn btn-secondary h-10 text-sm">
          {t("openSites")}
        </Link>
      </section>

      <p className="mt-10 max-w-3xl text-xs leading-relaxed text-ink-500">
        {t("noNetRevenue")} {t("noRawPlates")}
      </p>
    </main>
  );
}
