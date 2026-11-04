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
 * Every destination is always in the bar, at every width. On a phone the
 * brand, the theme switch and the language switch share the first line and
 * the four links wrap onto their own line; from 800px up the bar is one line.
 * Nothing is hidden behind a width breakpoint: a visitor on a phone must be
 * able to reach the guard, owner and admin surfaces without knowing the URL.
 */
export async function SiteHeader({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "nav" });

  return (
    <header id="top" className="border-b border-ink-200 bg-surface">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
        <Link href="/" aria-label={t("home")} className="shrink-0">
          <Brand />
        </Link>

        <nav
          aria-label={t("home")}
          className="order-3 grid w-full grid-cols-2 items-center gap-x-4 gap-y-1.5 text-sm min-[640px]:flex min-[640px]:flex-wrap min-[800px]:order-none min-[800px]:w-auto min-[800px]:flex-nowrap min-[800px]:gap-y-1"
        >
          <Link href="/p/aupp-main-gate" className="nav-link">
            {t("ticket")}
          </Link>
          <Link href="/guard/login" className="nav-link">
            {t("guard")}
          </Link>
          <Link href="/owner/sites" className="nav-link">
            {t("owner")}
          </Link>
          <Link href="/admin" className="nav-link">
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
