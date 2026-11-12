"use client";

import { useLocale, useTranslations } from "next-intl";

import { locales, type Locale } from "@/lib/i18n/config";
import { Link, usePathname } from "@/lib/i18n/navigation";

/**
 * The catalogue key that names each locale.
 *
 * The two labels are endonyms — "English" and "ភាសាខ្មែរ" — so a visitor
 * who cannot read the page's current language can still find their own.
 */
const LOCALE_LABEL_KEYS = {
  en: "english",
  km: "khmer",
} as const satisfies Record<Locale, "english" | "khmer">;

/**
 * The labels used on a phone.
 *
 * "English" and "ភាសាខ្មែរ" do not fit beside the theme and menu buttons on a
 * 320px screen. The short forms keep the meaning — the endonym is still
 * there, just abbreviated — and the full label returns from 640px up.
 */
const LOCALE_SHORT_KEYS = {
  en: "englishShort",
  km: "khmerShort",
} as const satisfies Record<Locale, "englishShort" | "khmerShort">;

/**
 * The locale switch.
 *
 * A visitor who lands on `/en` has to be able to reach the Khmer page, so
 * the switch sits in the header of every page. It is a **client component**
 * because the current path is only known in the browser: the switch has to
 * keep it, so `/en/me/pass` links to `/km/me/pass` and not to the
 * locale root.
 *
 * It is drawn as a segmented control: a globe, then the two languages in one
 * pill, with the current one raised. It stays compact enough for a 360px
 * phone, where an explicit "Language" label would not fit.
 */
export function LocaleSwitch() {
  const t = useTranslations("common");
  const currentLocale = useLocale();
  const pathname = usePathname();

  return (
    <div className="flex shrink-0 items-center gap-2">
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="hidden text-ink-400 lg:block"
      >
        <circle cx="12" cy="12" r="9" />
        <path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" />
      </svg>

      <ul
        aria-label={t("language")}
        className="flex items-center gap-0.5 rounded-full border border-ink-200 bg-ink-50/70 p-0.5 backdrop-blur-md"
      >
        {locales.map((locale) => {
          const isCurrent = locale === currentLocale;

          return (
            <li key={locale}>
              <Link
                href={pathname}
                locale={locale}
                lang={locale}
                aria-current={isCurrent ? "page" : undefined}
                className={
                  isCurrent
                    ? "block rounded-full bg-surface px-1.5 py-1 text-[12px] font-semibold whitespace-nowrap text-ink-950 shadow-sm sm:px-2 sm:text-[13px]"
                    : "block rounded-full px-1.5 py-1 text-[12px] font-medium whitespace-nowrap text-ink-600 transition-colors hover:bg-surface hover:text-ink-950 sm:px-2 sm:text-[13px]"
                }
              >
                <span className="sm:hidden">{t(LOCALE_SHORT_KEYS[locale])}</span>
                <span className="hidden sm:inline">{t(LOCALE_LABEL_KEYS[locale])}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
