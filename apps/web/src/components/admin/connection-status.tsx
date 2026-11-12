"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

/**
 * The connection banner.
 *
 * A parking office loses its link now and then. Without a word from the app,
 * a failed request looks like an empty report or a broken console; with one,
 * the reader knows the data is stale rather than absent, and that the page
 * will recover on its own.
 *
 * `navigator.onLine` is a hint, not a guarantee (a captive portal reports
 * "online"), so the banner is informational and never blocks the page.
 */
export function ConnectionStatus() {
  const t = useTranslations("admin.state");
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    function sync() {
      setOffline(!navigator.onLine);
    }

    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center gap-2.5 border-b border-amber-300 bg-amber-50 px-4 py-2 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
    >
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
        className="shrink-0"
      >
        <path d="M2 8.8a16 16 0 0 1 20 0M5 12.5a11 11 0 0 1 14 0M8.5 16.2a6 6 0 0 1 7 0M12 20h.01" />
        <path d="m3 3 18 18" />
      </svg>
      <span>
        <strong className="font-semibold">{t("offlineTitle")}</strong>{" "}
        <span className="text-amber-900/90 dark:text-amber-100/90">{t("offlineBody")}</span>
      </span>
    </div>
  );
}
