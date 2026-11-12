"use client";

import { useTranslations } from "next-intl";

import { Link, usePathname } from "@/lib/i18n/navigation";

/**
 * The admin console's side navigation.
 *
 * It is a client component for one reason: the current page is only known in
 * the browser. `usePathname` returns the path **without** the locale prefix,
 * so `/admin/revenue` matches on every locale and `Link` puts the prefix
 * back. The active item is filled and announced with `aria-current`.
 *
 * On a phone the list runs across the page and scrolls sideways; from `md` up
 * it is a column in the side bar.
 */
const ITEMS = [
  { key: "dashboard", href: "/admin", icon: "grid" },
  { key: "revenue", href: "/admin/revenue", icon: "chart" },
  { key: "adoption", href: "/admin/adoption", icon: "trend" },
  { key: "owners", href: "/admin/owners", icon: "users" },
  { key: "sites", href: "/admin/sites", icon: "building" },
  { key: "audit", href: "/admin/audit", icon: "list" },
] as const;

type IconName = (typeof ITEMS)[number]["icon"];

const PATHS: Record<IconName, React.ReactNode> = {
  grid: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
    </>
  ),
  trend: (
    <>
      <path d="M3 17l6-6 4 4 7-7" />
      <path d="M14 8h6v6" />
    </>
  ),
  users: (
    <>
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
    </>
  ),
  building: (
    <>
      <path d="M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16" />
      <path d="M16 9h2a2 2 0 0 1 2 2v10M2 21h20" />
      <path d="M8 7h4M8 11h4M8 15h4" />
    </>
  ),
  list: (
    <>
      <path d="M8 6h13M8 12h13M8 18h13" />
      <path d="M3 6h.01M3 12h.01M3 18h.01" />
    </>
  ),
};

function Icon({ name }: { name: IconName }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {PATHS[name]}
    </svg>
  );
}

export function AdminNav() {
  const t = useTranslations("admin.nav");
  const pathname = usePathname();

  return (
    <nav
      aria-label={t("title")}
      className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 md:mx-0 md:flex-col md:gap-0.5 md:overflow-visible md:px-0 md:pb-0"
    >
      {ITEMS.map((item) => {
        const active =
          item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={
              active
                ? "admin-nav-active flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold md:shrink"
                : "admin-nav-link flex shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-ink-600 transition-colors md:shrink"
            }
          >
            <Icon name={item.icon} />
            {t(item.key)}
          </Link>
        );
      })}
    </nav>
  );
}
