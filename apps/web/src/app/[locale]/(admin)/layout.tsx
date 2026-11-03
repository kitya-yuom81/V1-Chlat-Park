import { getTranslations } from "next-intl/server";

import { adminActor } from "@/lib/admin/server";
import { signOutAction } from "@/lib/auth/actions";
import { Link } from "@/lib/i18n/navigation";

/**
 * The admin console's frame: the side navigation and who is signed in.
 *
 * The access check itself is in every page (`requireAdmin`), because only a
 * page knows its own address to come back to after signing in. The links are
 * the locale-aware `Link`, so `/admin/revenue` keeps the `/en` or `/km`
 * prefix.
 */
const NAVIGATION = [
  { key: "dashboard", href: "/admin" },
  { key: "revenue", href: "/admin/revenue" },
  { key: "adoption", href: "/admin/adoption" },
  { key: "owners", href: "/admin/owners" },
  { key: "sites", href: "/admin/sites" },
  { key: "audit", href: "/admin/audit" },
] as const;

export default async function AdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "admin.nav" });
  const actor = await adminActor();

  return (
    <div className="min-h-screen md:flex">
      <aside className="w-full border-b border-ink-200 p-4 md:w-56 md:border-b-0 md:border-r">
        <h2 className="mb-4 text-lg font-bold">{t("title")}</h2>

        {actor?.role === "super_admin" && (
          <nav aria-label={t("title")} className="flex flex-wrap gap-3 md:flex-col">
            {NAVIGATION.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="text-sm text-ink-600 hover:text-ink-950"
              >
                {t(item.key)}
              </Link>
            ))}
          </nav>
        )}

        {actor && (
          <div className="mt-6 border-t border-ink-100 pt-4 text-xs text-ink-500">
            <p>{t("signedInAs")}</p>
            <p className="mt-0.5 break-all font-medium text-ink-800">
              {actor.displayName ?? actor.email}
            </p>
            <form action={signOutAction} className="mt-3">
              <input type="hidden" name="locale" value={locale} />
              <button type="submit" className="text-sm text-ink-600 underline hover:text-ink-950">
                {t("signOut")}
              </button>
            </form>
          </div>
        )}
      </aside>

      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
