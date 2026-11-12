"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

/**
 * The "still working" line under the skeleton.
 *
 * A skeleton answers "is anything happening?" for a second or two; after
 * that a frozen block looks like a broken page. When the wait passes a few
 * seconds this adds one quiet sentence, so a slow API reads as slow rather
 * than dead. It never replaces the skeleton — the page is still on its way.
 */
const AFTER_MS = 6_000;

export function SlowHint() {
  const t = useTranslations("admin.state");
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);

  if (!slow) return null;

  return (
    <p
      role="status"
      aria-live="polite"
      className="mt-6 flex items-center gap-2 text-sm text-ink-500"
    >
      <span
        className="size-3.5 animate-spin rounded-full border-2 border-ink-300 border-t-ink-600"
        aria-hidden="true"
      />
      {t("slowHint")}
    </p>
  );
}
