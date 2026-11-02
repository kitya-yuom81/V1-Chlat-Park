"use client";

import { useTranslations } from "next-intl";

/**
 * The console's loading state.
 *
 * Every panel is a server-rendered report, so a slow API would otherwise leave
 * the operator looking at the previous page with no sign that anything is
 * happening. Next renders this skeleton while the segment's data resolves, and
 * `aria-busy` plus a status message make the wait audible to a screen reader.
 */
export default function AdminLoading() {
  const t = useTranslations("common");

  return (
    <main className="mx-auto max-w-6xl px-4 py-10" aria-busy="true">
      <p role="status" className="sr-only">
        {t("loading")}
      </p>

      <div className="h-8 w-56 animate-pulse rounded bg-ink-200" />
      <div className="mt-3 h-4 w-96 max-w-full animate-pulse rounded bg-ink-100" />

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((card) => (
          <div key={card} className="h-32 animate-pulse rounded-card bg-ink-100" />
        ))}
      </div>

      <div className="mt-8 h-72 animate-pulse rounded-card bg-ink-100" />
    </main>
  );
}
