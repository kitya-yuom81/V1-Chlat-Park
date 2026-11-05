import { getTranslations } from "next-intl/server";

import { Brand } from "@/components/brand";
import { Link } from "@/lib/i18n/navigation";

/** Chlat Park on Facebook. */
const FACEBOOK_URL = "https://web.facebook.com/profile.php?id=61595294861698";

/**
 * The site footer.
 *
 * The columns are the site map the header cannot fit on a phone: the product
 * surfaces (park, guard, owner, admin) and the landing page's sections. The
 * section links are absolute (`/en/#why`) rather than bare anchors, because
 * the footer also appears on pages that are not the landing page.
 */
export async function SiteFooter({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "footer" });

  const product = [
    { href: "/p/aupp-main-gate", label: t("parkHere") },
    { href: "/guard/login", label: t("guard") },
    { href: "/owner/sites", label: t("owner") },
    { href: "/admin", label: t("admin") },
  ] as const;

  const sections = [
    { hash: "overview", label: t("overview") },
    { hash: "why", label: t("why") },
    { hash: "how", label: t("how") },
    { hash: "teams", label: t("teams") },
    { hash: "follow", label: t("follow") },
  ] as const;

  return (
    <footer className="mt-16 border-t border-ink-200 bg-surface">
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <div>
            <Link href="/" className="inline-block">
              <Brand />
            </Link>
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-ink-600">{t("tagline")}</p>
          </div>

          <nav aria-labelledby="footer-product">
            <h2
              id="footer-product"
              className="text-xs font-semibold tracking-[0.14em] text-ink-500 uppercase"
            >
              {t("product")}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {product.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="text-ink-600 transition-colors hover:text-ink-950"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-labelledby="footer-explore">
            <h2
              id="footer-explore"
              className="text-xs font-semibold tracking-[0.14em] text-ink-500 uppercase"
            >
              {t("explore")}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm">
              {sections.map((section) => (
                <li key={section.hash}>
                  <a
                    href={`/${locale}/#${section.hash}`}
                    className="text-ink-600 transition-colors hover:text-ink-950"
                  >
                    {section.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div>
            <h2 className="text-xs font-semibold tracking-[0.14em] text-ink-500 uppercase">
              {t("follow")}
            </h2>
            <a
              href={FACEBOOK_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-lg border border-ink-200 bg-ink-50 px-3 py-2 text-sm font-medium text-ink-700 transition-colors hover:border-ink-300 hover:text-ink-950"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="text-[#1877f2]"
              >
                <path d="M13.5 21v-7.5h2.6l.4-3h-3V8.6c0-.87.24-1.46 1.5-1.46h1.6V4.45c-.28-.04-1.23-.12-2.34-.12-2.32 0-3.9 1.42-3.9 4.02v2.24H7.7v3h2.66V21h3.14Z" />
              </svg>
              {t("followCta")}
            </a>
            <p className="mt-4 text-xs leading-relaxed text-ink-500">{t("followNote")}</p>
          </div>
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-ink-200 pt-6 text-xs text-ink-500 sm:flex-row sm:items-center sm:justify-between">
          <p>{t("built")}</p>
          <div className="flex items-center gap-4">
            <p>{t("rights", { year: new Date().getFullYear() })}</p>
            <a
              href="#top"
              className="font-medium text-ink-600 transition-colors hover:text-ink-950"
            >
              {t("backToTop")}
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
