"use client";

import { useLocale } from "next-intl";
import { usePathname } from "next/navigation";

/**
 * The language button of the full-screen apps (rider phone, guard tablet),
 * which hide the site header and its switch.
 *
 * One tap moves to the other language on the **same page**, keeping the
 * query too (`/en/pay?site=…` → `/km/pay?site=…`). The label is the other
 * language's own name, so someone who cannot read the current page can still
 * find theirs. Without script the plain link still works (without the query).
 */
export function LangToggle({ className = "lang-toggle" }: { className?: string }) {
  const locale = useLocale();
  const pathname = usePathname() ?? "/";
  const other = locale === "km" ? "en" : "km";
  const href = `/${other}${pathname.replace(/^\/(en|km)(?=\/|$)/, "")}`;

  return (
    <a
      className={className}
      href={href}
      lang={other}
      hrefLang={other}
      aria-label={other === "km" ? "ភាសាខ្មែរ" : "English"}
      onClick={(event) => {
        event.preventDefault();
        window.location.assign(href + window.location.search);
      }}
    >
      {other === "km" ? "ខ្មែរ" : "EN"}
    </a>
  );
}
