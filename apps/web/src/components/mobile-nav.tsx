"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

import { LocaleSwitch } from "@/components/locale-switch";
import { ThemeToggle } from "@/components/theme-toggle";
import { Link } from "@/lib/i18n/navigation";

/**
 * The site navigation on a narrow screen.
 *
 * Below 800px the four destinations do not fit on the bar, so they move
 * behind a three-line button: tap it and the four links drop down. Above
 * 800px this component is not rendered at all and the header shows the
 * inline navigation instead.
 *
 * The panel closes on a link, on an outside tap, and on Escape (which also
 * returns focus to the button). It is a plain `<nav>` of real links, so the
 * destinations are still crawlable and reachable without JavaScript once the
 * menu is open.
 */
const ITEMS = [
  { href: "/p/aupp-main-gate", key: "ticket" },
  { href: "/guard/login", key: "guard" },
  { href: "/owner/sites", key: "owner" },
  { href: "/admin", key: "admin" },
] as const;

export function MobileNav() {
  const t = useTranslations("nav");
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;

    function onPointerDown(event: PointerEvent) {
      if (root.current && !root.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    }

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div className="relative min-[800px]:hidden" ref={root}>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-controls="site-nav-menu"
        aria-label={t("menu")}
        title={t("menu")}
        className="grid size-9 place-items-center rounded-full border border-ink-200 bg-surface text-ink-700 transition-colors hover:border-ink-300 hover:text-ink-950"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {open ? <path d="m6 6 12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
        </svg>
      </button>

      <div
        id="site-nav-menu"
        hidden={!open}
        className="absolute end-0 top-[calc(100%+8px)] z-50 w-60 overflow-hidden rounded-xl border border-ink-200 bg-surface p-1.5 shadow-[0_20px_48px_rgba(15,23,42,0.18)]"
      >
        <nav aria-label={t("home")}>
          <ul className="flex flex-col">
            {ITEMS.map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className="block rounded-lg px-3 py-2.5 text-sm font-medium text-ink-700 transition-colors hover:bg-ink-100 hover:text-ink-950"
                >
                  {t(item.key)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        {/* On a phone the bar has no room for the theme and language
            controls, so they live here, under the destinations. */}
        <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-ink-200 px-1 pt-2.5 min-[640px]:hidden">
          <ThemeToggle />
          <LocaleSwitch />
        </div>
      </div>
    </div>
  );
}
