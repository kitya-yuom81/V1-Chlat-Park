"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { applyStoredTheme, applyTheme, oppositeTheme, persistTheme } from "@/lib/theme";

/**
 * The light/dark switch.
 *
 * The `<html>` class is the source of truth (set by the boot script before
 * the first paint), so the button reads it rather than keeping a second copy
 * of the state. The first render is a neutral placeholder: the server cannot
 * know the visitor's choice, and rendering a guessed icon would flash the
 * wrong one.
 */
export function ThemeToggle() {
  const t = useTranslations("common");
  const [dark, setDark] = useState<boolean | null>(null);

  useEffect(() => {
    // The server may have rendered nothing (a first visit), so read the
    // resolved theme rather than trusting the class alone.
    applyStoredTheme();
    setDark(document.documentElement.classList.contains("dark"));
  }, []);

  function toggle() {
    const next = oppositeTheme();

    applyTheme(next);
    persistTheme(next);
    setDark(next === "dark");
  }

  const label = dark ? t("switchToLight") : t("switchToDark");

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      aria-pressed={dark ?? false}
      className="grid size-8 shrink-0 place-items-center rounded-full border border-ink-200 bg-surface/70 text-ink-600 backdrop-blur-md transition-colors hover:border-ink-300 hover:text-ink-950 sm:size-9"
    >
      {dark === null ? (
        <span className="size-[18px]" />
      ) : dark ? (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
        </svg>
      ) : (
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
        </svg>
      )}
    </button>
  );
}
