"use client";

import { useTranslations } from "next-intl";

import { Link, usePathname } from "@/lib/i18n/navigation";

/**
 * The console's navigation.
 *
 * `usePathname` is next-intl's: it returns the path without the locale, so the
 * active state survives the locale switch. The links are the locale-aware
 * `Link`, so an admin page can never drop the locale prefix.
 */
const ITEMS = [
  { key: "dashboard", href: "/admin" },
  { key: "revenue", href: "/admin/revenue" },
  { key: "adoption", href: "/admin/adoption" },
  { key: "sites", href: "/admin/sites" },
  { key: "owners", href: "/admin/owners" },
  { key: "users", href: "/admin/users" },
  { key: "audit", href: "/admin/audit" },
] as const;

export function AdminNav() {
  const t = useTranslations("admin.nav");
  const pathname = usePathname();

  return (
    <nav aria-label={t("label")} className="flex flex-wrap gap-1 md:flex-col">
      {ITEMS.map((item) => {
        const active =
          pathname === item.href ||
          (item.href !== "/admin" && pathname.startsWith(`${item.href}/`));

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "rounded-md bg-ink-950 px-3 py-2 text-sm font-medium text-white"
                : "rounded-md px-3 py-2 text-sm text-ink-700 hover:bg-ink-100 hover:text-ink-950"
            }
          >
            {t(item.key)}
          </Link>
        );
      })}
    </nav>
  );
}
