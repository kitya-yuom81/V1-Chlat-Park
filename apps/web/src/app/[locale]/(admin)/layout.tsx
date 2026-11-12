import { getTranslations } from "next-intl/server";

import "@/styles/admin.css";

import { ConnectionStatus } from "@/components/admin/connection-status";
import { AdminNav } from "@/components/admin/nav";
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
 *
 * On a phone the side bar becomes a header strip and the navigation scrolls
 * across; from `md` up it is a fixed column that stays in view while a long
 * report scrolls.
 */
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
    <div className="admin-shell min-h-screen md:flex">
      {/* `top-14` clears the sticky site header (56px) so the console's own
          column does not slide underneath it. */}
      <aside className="border-b border-ink-200 bg-surface px-4 py-4 md:sticky md:top-14 md:h-[calc(100vh-3.5rem)] md:w-60 md:shrink-0 md:overflow-y-auto md:border-r md:border-b-0 md:px-5 md:py-6">
        <div className="flex items-center justify-between gap-3 md:block">
          <h2 className="text-lg font-bold tracking-tight text-ink-950">{t("title")}</h2>
          <Link
            href="/"
            className="text-xs font-medium text-ink-500 transition-colors hover:text-ink-950 md:mt-1 md:inline-block"
          >
            {t("viewSite")}
          </Link>
        </div>

        {actor?.role === "super_admin" && (
          <div className="mt-4 md:mt-6">
            <AdminNav />
          </div>
        )}

        {actor && (
          <div className="mt-5 border-t border-ink-200 pt-4 text-xs text-ink-500 md:mt-6">
            <p>{t("signedInAs")}</p>
            <p className="mt-0.5 truncate font-medium text-ink-800">
              {actor.displayName ?? actor.email}
            </p>
            <form action={signOutAction} className="mt-3">
              <input type="hidden" name="locale" value={locale} />
              <button
                type="submit"
                className="rounded-md text-sm text-ink-600 underline underline-offset-2 transition-colors hover:text-ink-950"
              >
                {t("signOut")}
              </button>
            </form>
          </div>
        )}
      </aside>

      <div className="min-w-0 flex-1">
        <ConnectionStatus />
        {children}
      </div>
    </div>
  );
}
