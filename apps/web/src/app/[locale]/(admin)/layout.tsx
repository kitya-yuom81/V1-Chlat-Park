import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";

import { AdminNav } from "@/components/admin/admin-nav";
import { loadActor } from "@/lib/auth/session";
import { isLocale } from "@/lib/i18n/config";

/**
 * The admin console's shell.
 *
 * The shell is the one place the console checks the actor's role. That check
 * is **UX, not authorization**: the API evaluates every `platform.*` call with
 * the same function it uses for every other role, and a non-super-admin gets
 * a 403 regardless of what this layout renders (RBAC-004). The check exists so
 * an operator who is signed in as somebody else sees a clear message instead
 * of a page full of forbidden panels.
 *
 * When the API cannot be reached, `loadActor` returns `null`; the shell renders
 * the navigation and the pages show their own error states, rather than
 * claiming the visitor is signed out when the truth is "the API is down".
 */
export default async function AdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!isLocale(locale)) {
    notFound();
  }

  setRequestLocale(locale);

  const t = await getTranslations({ locale, namespace: "admin.nav" });
  const errors = await getTranslations({ locale, namespace: "admin.errors" });

  const actor = await loadActor().catch(() => null);

  const forbidden = actor !== null && actor.role !== "super_admin";

  return (
    <div className="min-h-screen md:flex">
      <aside className="w-full border-b border-ink-200 bg-white p-4 md:w-60 md:border-b-0 md:border-r">
        <p className="mb-4 px-3 text-base font-bold tracking-tight text-ink-950">{t("label")}</p>
        <AdminNav />
      </aside>

      <div className="min-w-0 flex-1">
        {forbidden ? (
          <main className="mx-auto max-w-3xl px-4 py-16">
            <div
              role="alert"
              className="rounded-lg border border-danger-500/40 bg-danger-500/5 p-6 text-ink-800"
            >
              <h1 className="text-xl font-semibold text-ink-950">{errors("forbidden")}</h1>
            </div>
          </main>
        ) : (
          children
        )}
      </div>
    </div>
  );
}
