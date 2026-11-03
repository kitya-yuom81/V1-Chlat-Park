import { getTranslations } from "next-intl/server";

import type { PeriodProblem } from "@/lib/admin/period";
import { API_UNAVAILABLE, type AdminLoadError } from "@/lib/admin/server";

/**
 * Small building blocks shared by the admin pages. Server components only:
 * nothing here runs in the browser. Every state a page can be in has one
 * block here, so the six pages look and read the same: loading
 * (`PageSkeleton`), empty (`DataTable`'s `empty`, `EmptyState`), failed
 * (`ErrorNotice`), a filter that cannot be used (`FilterProblem`), and no
 * access (`Forbidden`).
 */

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <header>
      <h1 className="text-2xl font-bold tracking-tight text-ink-950">{title}</h1>
      {subtitle && <p className="mt-1 text-ink-600">{subtitle}</p>}
    </header>
  );
}

export function StatCard({
  label,
  value,
  note,
  tone = "default",
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "default" | "warning";
}) {
  return (
    <article
      className={`surface rounded-lg p-5 ${tone === "warning" ? "border border-amber-300 bg-amber-50" : ""}`}
    >
      <p className="text-sm font-medium text-ink-600">{label}</p>
      <p className="mt-3 text-2xl font-semibold tabular-nums text-ink-950">{value}</p>
      {note && <p className="mt-2 text-xs text-ink-500">{note}</p>}
    </article>
  );
}

export function Panel({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="surface mt-8 overflow-hidden rounded-lg">
      <div className="border-b border-ink-100 px-5 py-4">
        <h2 className="text-lg font-semibold text-ink-900">{title}</h2>
        {description && <p className="mt-1 text-sm text-ink-600">{description}</p>}
      </div>
      {children}
    </section>
  );
}

/** A table with a header row. `rows` empty → the `empty` message. */
export function DataTable({
  headers,
  rows,
  empty,
  minWidth = 720,
}: {
  headers: string[];
  rows: React.ReactNode[][];
  empty: string;
  minWidth?: number;
}) {
  if (rows.length === 0) {
    return <p className="p-8 text-center text-sm text-ink-600">{empty}</p>;
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" style={{ minWidth }}>
        <thead className="bg-ink-50">
          <tr>
            {headers.map((header) => (
              <th key={header} className="px-5 py-3 font-medium text-ink-600">
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-100">
          {rows.map((cells, index) => (
            <tr key={index} className="transition hover:bg-ink-50">
              {cells.map((cell, cellIndex) => (
                <td key={cellIndex} className="px-5 py-3 tabular-nums text-ink-800">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * Why a page or a panel has no data, in the reader's language, with the one
 * action that can help: try again (the API was down or busy), or reset the
 * filters (the API refused them). The request id lets support find the log
 * line; the API's own English message is shown only for refused filters,
 * where it names the field.
 */
export async function ErrorNotice({
  error,
  title,
  retryHref,
  resetHref,
}: {
  error: AdminLoadError;
  title?: string;
  retryHref: string;
  resetHref?: string;
}) {
  const t = await getTranslations("admin.state");
  const body =
    error.kind === "forbidden"
      ? t("forbiddenBody")
      : error.kind === "invalid"
        ? t("invalidBody")
        : t("unavailableBody");

  return (
    <div
      role="alert"
      className="mt-6 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-900"
    >
      <p className="font-medium">{title ?? t("loadFailed")}</p>
      <p className="mt-1">{body}</p>
      {error.kind === "invalid" && error.message && (
        <p className="mt-1 text-xs text-red-800">{error.message}</p>
      )}
      <div className="mt-3 flex flex-wrap gap-3">
        {error.kind === "unavailable" && (
          <a
            href={retryHref}
            className="rounded-md bg-red-900 px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
          >
            {t("retry")}
          </a>
        )}
        {error.kind === "invalid" && resetHref && (
          <a
            href={resetHref}
            className="rounded-md bg-red-900 px-3 py-1.5 text-xs font-medium text-white hover:opacity-90"
          >
            {t("resetFilters")}
          </a>
        )}
      </div>
      {error.requestId && (
        <p className="mt-3 text-xs text-red-700">
          {t("requestId")}: {error.requestId}
        </p>
      )}
    </div>
  );
}

/** A date filter in the address that cannot be used: nothing was fetched. */
export async function FilterProblem({
  problem,
  resetHref,
}: {
  problem: PeriodProblem;
  resetHref: string;
}) {
  const t = await getTranslations("admin.period");
  const ts = await getTranslations("admin.state");
  return (
    <div
      role="alert"
      className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
    >
      <p className="font-medium">{ts("filterTitle")}</p>
      <p className="mt-1">{t(problem)}</p>
      <a
        href={resetHref}
        className="mt-3 inline-block rounded-md border border-amber-400 px-3 py-1.5 text-xs font-medium hover:bg-amber-100"
      >
        {ts("resetFilters")}
      </a>
    </div>
  );
}

/** Nothing to show yet — not an error. */
export function EmptyState({ title, body }: { title: string; body?: string }) {
  return (
    <div role="status" className="surface mt-6 rounded-lg p-8 text-center">
      <p className="font-medium text-ink-900">{title}</p>
      {body && <p className="mt-1 text-sm text-ink-600">{body}</p>}
    </div>
  );
}

/** A grey block that stands in for text while a page loads. */
function Bone({ className }: { className: string }) {
  return <div className={`animate-pulse rounded bg-ink-100 ${className}`} />;
}

/**
 * The shape of an admin page while its numbers load: a title, a row of
 * cards and a table. The words are for screen readers; the blocks are for
 * eyes.
 */
export function PageSkeleton({ label }: { label: string }) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-10" aria-busy="true">
      <p role="status" className="sr-only">
        {label}
      </p>
      <Bone className="h-8 w-64" />
      <Bone className="mt-3 h-4 w-96 max-w-full" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((key) => (
          <div key={key} className="surface rounded-lg p-5">
            <Bone className="h-4 w-24" />
            <Bone className="mt-4 h-7 w-32" />
          </div>
        ))}
      </div>
      <div className="surface mt-8 rounded-lg p-5">
        <Bone className="h-5 w-40" />
        {[0, 1, 2, 3, 4].map((key) => (
          <Bone key={key} className="mt-4 h-4 w-full" />
        ))}
      </div>
    </main>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
    >
      {children}
    </div>
  );
}

/**
 * Signed in, but not a super admin (an owner or a guard who opened an admin
 * address). The way out is the home page, or signing out in the side bar to
 * sign in with another account.
 */
export function Forbidden({
  title,
  body,
  homeHref,
  homeLabel,
}: {
  title: string;
  body: string;
  homeHref: string;
  homeLabel: string;
}) {
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <h1 className="text-xl font-bold text-ink-950">{title}</h1>
      <p className="mt-2 text-ink-600">{body}</p>
      <a
        href={homeHref}
        className="mt-6 inline-block rounded-md border border-ink-200 px-4 py-2 text-sm font-medium text-ink-700 hover:bg-ink-50"
      >
        {homeLabel}
      </a>
    </main>
  );
}

/** {@link Forbidden} with the admin console's words. */
export async function AdminForbidden({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "admin.forbidden" });
  return (
    <Forbidden title={t("title")} body={t("body")} homeHref={`/${locale}`} homeLabel={t("home")} />
  );
}

/**
 * The whole page when the API did not answer the access check. Nothing about
 * the page can be shown yet, so it is only the notice and "Try again".
 */
export function AdminUnavailable({ retryHref }: { retryHref: string }) {
  return (
    <main className="mx-auto max-w-xl px-4 py-16">
      <ErrorNotice error={API_UNAVAILABLE} retryHref={retryHref} />
    </main>
  );
}

/** A green or grey pill: active / not active. */
export function StatusBadge({ active, on, off }: { active: boolean; on: string; off: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
        active ? "bg-green-50 text-green-700" : "bg-ink-100 text-ink-700"
      }`}
    >
      {active ? on : off}
    </span>
  );
}
