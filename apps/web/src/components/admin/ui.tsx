import { getTranslations } from "next-intl/server";

import { SlowHint } from "@/components/admin/slow-hint";
import type { PeriodProblem } from "@/lib/admin/period";
import { API_UNAVAILABLE, type AdminLoadError } from "@/lib/admin/server";
import { signOutAction } from "@/lib/auth/actions";
import { Link } from "@/lib/i18n/navigation";

/**
 * Small building blocks shared by the admin pages. Server components only:
 * nothing here runs in the browser. Every state a page can be in has one
 * block here, so the six pages look and read the same: loading
 * (`PageSkeleton`), empty (`DataTable`'s `empty`, `EmptyState`), failed
 * (`ErrorNotice`), a filter that cannot be used (`FilterProblem`), and no
 * access (`Forbidden`).
 */

export function PageHeader({
  title,
  subtitle,
  eyebrow,
  action,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        {eyebrow && (
          <p className="admin-eyebrow text-[11.5px] font-semibold tracking-[0.14em] uppercase">
            {eyebrow}
          </p>
        )}
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-ink-950 sm:text-[1.75rem]">
          {title}
        </h1>
        {subtitle && <p className="mt-2 text-ink-600">{subtitle}</p>}
      </div>
      {action}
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
      className={`admin-stat surface rounded-xl p-5 transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_rgba(15,23,42,0.08)] ${
        tone === "warning"
          ? "border-amber-300 bg-amber-50 dark:border-amber-500/40 dark:bg-amber-500/10"
          : ""
      }`}
    >
      <p className="text-sm font-medium text-ink-600">{label}</p>
      <p className="mt-3 text-2xl font-semibold tabular-nums text-ink-950">{value}</p>
      {note && <p className="mt-2 text-xs text-ink-500">{note}</p>}
    </article>
  );
}

/**
 * A section title with the console's accent rule.
 *
 * Every report uses the same shape: a short rule, the title, and — when the
 * section leads somewhere — a quiet link with an arrow that moves on hover.
 */
export function SectionHeading({
  title,
  description,
  href,
  linkLabel,
}: {
  title: string;
  description?: string;
  href?:
    | "/admin"
    | "/admin/revenue"
    | "/admin/adoption"
    | "/admin/owners"
    | "/admin/sites"
    | "/admin/audit";
  linkLabel?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 border-b border-ink-200 pb-3">
      <div>
        <h2 className="flex items-center gap-2.5 text-lg font-semibold tracking-tight text-ink-900">
          <span className="admin-accent-bar h-4 w-1 rounded-full" aria-hidden="true" />
          {title}
        </h2>
        {description && <p className="mt-1 text-sm text-ink-600">{description}</p>}
      </div>
      {href && linkLabel && (
        <Link
          href={href}
          className="group inline-flex items-center gap-1 text-sm font-medium text-ink-600 transition-colors hover:text-ink-950"
        >
          {linkLabel}
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="transition-transform duration-150 group-hover:translate-x-0.5"
          >
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </Link>
      )}
    </div>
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
    <section className="surface mt-6 overflow-hidden rounded-xl">
      <div className="border-b border-ink-200 px-5 py-4">
        <h2 className="flex items-center gap-2.5 text-base font-semibold tracking-tight text-ink-900">
          <span className="admin-accent-bar h-4 w-1 rounded-full" aria-hidden="true" />
          {title}
        </h2>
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
  emptyAction,
  minWidth = 720,
}: {
  headers: string[];
  rows: React.ReactNode[][];
  empty: string;
  /** A way out of an empty filtered list: "Clear filters", "Widen the period". */
  emptyAction?: { href: string; label: string };
  minWidth?: number;
}) {
  if (rows.length === 0) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm text-ink-600">{empty}</p>
        {emptyAction && (
          <a
            href={emptyAction.href}
            className="mt-4 inline-flex items-center rounded-md border border-ink-200 px-3 py-1.5 text-xs font-semibold text-ink-700 transition-colors hover:border-ink-300 hover:text-ink-950"
          >
            {emptyAction.label}
          </a>
        )}
      </div>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm" style={{ minWidth }}>
        <thead className="bg-ink-50">
          <tr>
            {headers.map((header) => (
              <th
                key={header}
                className="px-5 py-3 text-[11px] font-semibold tracking-[0.06em] text-ink-500 uppercase"
              >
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
      className="mt-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 dark:border-red-500/40 dark:bg-red-500/10 dark:text-red-200"
    >
      <p className="font-medium">{title ?? t("loadFailed")}</p>
      <p className="mt-1">{body}</p>
      {error.kind === "invalid" && error.message && (
        <p className="mt-1 text-xs text-red-800 dark:text-red-300">{error.message}</p>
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
        <p className="mt-3 text-xs text-red-700 dark:text-red-300">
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
      className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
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

/**
 * Nothing to show yet — not an error.
 *
 * An empty screen should still tell the reader what to do next, so the
 * block carries an optional next step: widen the period, or clear the
 * filters that produced no rows.
 */
export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: { href: string; label: string };
}) {
  return (
    <div role="status" className="surface mt-6 rounded-xl px-6 py-10 text-center">
      <span
        className="mx-auto grid size-11 place-items-center rounded-full bg-ink-100 text-ink-500"
        aria-hidden="true"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
      </span>
      <p className="mt-4 font-semibold text-ink-900">{title}</p>
      {body && <p className="mx-auto mt-1 max-w-md text-sm text-ink-600">{body}</p>}
      {action && (
        <a
          href={action.href}
          className="admin-btn-primary mt-5 inline-flex items-center rounded-md px-4 py-2 text-sm font-semibold"
        >
          {action.label}
        </a>
      )}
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
          <div key={key} className="surface rounded-xl p-5">
            <Bone className="h-4 w-24" />
            <Bone className="mt-4 h-7 w-32" />
          </div>
        ))}
      </div>
      <div className="surface mt-8 rounded-xl p-5">
        <Bone className="h-5 w-40" />
        {[0, 1, 2, 3, 4].map((key) => (
          <Bone key={`${key}`} className="mt-4 h-4 w-full" />
        ))}
      </div>
      <SlowHint />
    </main>
  );
}

export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="mt-6 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-100"
    >
      {children}
    </div>
  );
}

/**
 * Signed in, but not a super admin (an owner or a guard who opened an admin
 * address).
 *
 * The refusal explains why and gives two ways out: leave for the home page,
 * or sign out and come back with an account that has the permission. A dead
 * end would leave the reader guessing whether they typed the address wrong.
 */
export function Forbidden({
  title,
  body,
  homeHref,
  homeLabel,
  locale,
  switchLabel,
}: {
  title: string;
  body: string;
  homeHref: string;
  homeLabel: string;
  locale?: string;
  switchLabel?: string;
}) {
  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <span
        className="mx-auto grid size-12 place-items-center rounded-full bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
        aria-hidden="true"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect x="4" y="10" width="16" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </svg>
      </span>
      <h1 className="mt-4 text-xl font-bold text-ink-950">{title}</h1>
      <p className="mt-2 text-ink-600">{body}</p>

      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        <a
          href={homeHref}
          className="inline-flex rounded-md border border-ink-200 px-4 py-2 text-sm font-medium text-ink-700 transition-colors hover:bg-ink-50"
        >
          {homeLabel}
        </a>

        {locale && switchLabel && switchLabel.length > 0 && (
          <form action={signOutAction}>
            <input type="hidden" name="locale" value={locale} />
            <button
              type="submit"
              className="admin-btn-primary rounded-md px-4 py-2 text-sm font-semibold"
            >
              {switchLabel}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}

/** {@link Forbidden} with the admin console's words. */
export async function AdminForbidden({ locale }: { locale: string }) {
  const t = await getTranslations({ locale, namespace: "admin.forbidden" });
  return (
    <Forbidden
      title={t("title")}
      body={t("body")}
      homeHref={`/${locale}`}
      homeLabel={t("home")}
      locale={locale}
      switchLabel={t("switchAccount")}
    />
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
        active
          ? "bg-green-50 text-green-700 dark:bg-emerald-500/15 dark:text-emerald-300"
          : "bg-ink-100 text-ink-700"
      }`}
    >
      {active ? on : off}
    </span>
  );
}
