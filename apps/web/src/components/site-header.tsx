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
 * The theme and language controls are always on screen. On a phone they wrap
 * onto a second row of their own rather than being tucked into the menu, so
 * changing language or theme is a single tap.
 */
export async function SiteHeader({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "nav" });

  return (
    <header
      id="top"
      className="sticky top-0 z-40 border-b border-ink-200/70 bg-surface/75 backdrop-blur-xl backdrop-saturate-150 supports-[not(backdrop-filter:blur(0))]:bg-surface"
    >
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5">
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

        {/* `ms-auto` + wrapping: on a 320px phone this group drops to its own
            row and stays fully visible; from 390px it shares the first row. */}
        <div className="ms-auto flex items-center gap-2">
          <ThemeToggle />
          <LocaleSwitch />
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
