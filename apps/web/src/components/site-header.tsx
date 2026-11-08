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
 * The four destinations are always reachable, but how they are shown
 * depends on the width:
 *
 * - from 800px up there is room on the bar, so they are inline;
 * - below 800px they move behind the three-line button, which drops them
 *   down when tapped (`MobileNav`).
 *
 * Nothing is dropped at any width: a visitor on a phone must be able to
 * reach the guard, owner and admin surfaces without knowing the URL.
 */
export async function SiteHeader({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "nav" });

  return (
    <header id="top" className="border-b border-ink-200 bg-surface">
      {/* `flex-wrap` is the last line of defence on a 320px screen: the
          brand and the controls cannot share one row there, so the controls
          drop to their own row instead of pushing the bar sideways. */}
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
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

        <div className="ml-auto flex items-center gap-2">
          {/* On a phone the theme and language controls do not fit beside
              the brand; they move into the menu panel (see `MobileNav`). */}
          <div className="hidden items-center gap-2 min-[640px]:flex">
            <ThemeToggle />
            <LocaleSwitch />
          </div>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}
