"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

/**
 * The landing page's section menu.
 *
 * It stays out of the way as a single floating button in the corner; the
 * destinations appear only when the reader asks for them. Every link is a
 * plain anchor, so the menu works without JavaScript — only the open/close
 * behaviour and the current-section highlight need it.
 *
 * The highlight is an `IntersectionObserver` that marks the section crossing
 * the middle of the viewport as current.
 */
const SECTIONS = ["overview", "why", "how", "teams", "follow"] as const;

type Section = (typeof SECTIONS)[number];

export function SectionNav() {
  const t = useTranslations("home.sections");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<Section>("overview");
  const [atFooter, setAtFooter] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Tuck the button away once the footer is on screen, so it never sits on
  // top of the footer's own links.
  useEffect(() => {
    const footer = document.querySelector("footer");

    if (!footer || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => setAtFooter(entries[0]?.isIntersecting ?? false),
      {
        threshold: 0,
      },
    );

    observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (atFooter) setOpen(false);
  }, [atFooter]);

  // Close on an outside click or Escape, and give focus back to the button.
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

  // Track the section in view.
  useEffect(() => {
    const elements = SECTIONS.map((id) => document.getElementById(id)).filter(
      (element): element is HTMLElement => element !== null,
    );

    if (typeof IntersectionObserver === "undefined" || elements.length === 0) {
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

        if (visible) {
          setActive(visible.target.id as Section);
        }
      },
      { rootMargin: "-45% 0px -45% 0px", threshold: [0, 0.25, 0.5, 1] },
    );

    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, []);

  return (
    <div className={`landing-jump${atFooter ? " landing-jump-hidden" : ""}`} ref={root}>
      <button
        ref={button}
        type="button"
        className="landing-jump-btn"
        aria-expanded={open}
        aria-controls="landing-section-menu"
        onClick={() => setOpen((value) => !value)}
      >
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M8 6h13M8 12h13M8 18h13" />
          <path d="M3 6h.01M3 12h.01M3 18h.01" />
        </svg>
        {t("label")}
        <svg
          width="13"
          height="13"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="landing-jump-chevron"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      <div id="landing-section-menu" className="landing-jump-panel" hidden={!open}>
        <ul className="landing-jump-list">
          {SECTIONS.map((id) => (
            <li key={id}>
              <a
                href={`#${id}`}
                className="landing-jump-item"
                aria-current={active === id ? "true" : undefined}
                onClick={() => setOpen(false)}
              >
                <span className="landing-jump-dot" aria-hidden="true" />
                {t(id)}
              </a>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
