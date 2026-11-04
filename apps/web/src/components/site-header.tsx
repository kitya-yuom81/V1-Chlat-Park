import { getTranslations } from "next-intl/server";

import { Brand } from "@/components/brand";
import { LocaleSwitch } from "@/components/locale-switch";
import { ThemeToggle } from "@/components/theme-toggle";
import { Link } from "@/lib/i18n/navigation";

/**
 * The site header.
 *
 * It links to the surfaces a person can land on, and it is the one place
 * that decides what the navigation looks like. The links are the
 * locale-aware `Link`, so the locale prefix is always present.
 *
 * On a phone the bar keeps three things on one line — the brand, the theme
 * switch and the language switch — and drops the destinations to a second
 * line. Owner and admin are staff tools; they appear in the bar from `md`
 * up and are always reachable from the landing page's teams section.
 */
export async function SiteHeader({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "nav" });

  return (
    <header id="top" className="border-b border-ink-200 bg-surface">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3">
        <Link href="/" aria-label={t("home")} className="shrink-0">
          <Brand />
        </Link>

        <nav
          aria-label={t("home")}
          className="order-3 flex w-full flex-wrap items-center gap-x-5 gap-y-1 text-sm sm:order-none sm:w-auto"
        >
          <Link href="/p/aupp-main-gate" className="nav-link">
            {t("ticket")}
          </Link>
          <Link href="/guard/login" className="nav-link">
            {t("guard")}
          </Link>
          <Link href="/owner/sites" className="nav-link hidden lg:inline-flex">
            {t("owner")}
          </Link>
          <Link href="/admin" className="nav-link hidden lg:inline-flex">
            {t("admin")}
          </Link>
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <ThemeToggle />
          <LocaleSwitch />
        </div>
      </div>
    </header>
  );
}
