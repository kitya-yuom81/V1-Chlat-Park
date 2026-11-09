import { getTranslations } from "next-intl/server";

import { Brand } from "@/components/brand";
import { LocaleSwitch } from "@/components/locale-switch";
import { MobileNav } from "@/components/mobile-nav";
import { ThemeToggle } from "@/components/theme-toggle";
import { Link } from "@/lib/i18n/navigation";

/**
 * The site header.
 *
 * It links to the surfaces a person can land on, and it is the one place
 * that decides what the navigation looks like. The links are the
 * locale-aware `Link`, so the locale prefix is always present.
 *
 * The bar is a floating acrylic strip: it stays at the top while the page
 * scrolls and a frosted, translucent surface keeps the copy behind it
 * legible without hiding it.
 *
 * What is shown depends on the width, but nothing disappears:
 *
 * - from 800px up there is room for the four destinations inline;
 * - below that they move behind the three-line button (`MobileNav`).
 *
 * The theme and language controls are always on screen and always on the
 * brand's row: on a phone they shrink (and the language switch shows short
 * labels) rather than being tucked into the menu or wrapping away.
 */
export async function SiteHeader({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "nav" });

  return (
    <header id="top" className="site-header sticky top-0 z-40">
      {/*
        One row at every width. The controls are sized down on a phone and
        the language switch uses short labels, so the brand and the three
        controls share the bar instead of wrapping onto a second line.
      */}
      <div className="mx-auto flex max-w-5xl items-center gap-x-2 px-3 py-2 sm:gap-x-4 sm:px-4 sm:py-2.5">
        <Link href="/" aria-label={t("home")} className="shrink-0">
          <Brand />
        </Link>

        <nav
          aria-label={t("home")}
          className="hidden items-center gap-x-5 text-sm min-[800px]:flex"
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

        <div className="ms-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
          <ThemeToggle />
          <LocaleSwitch />
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
