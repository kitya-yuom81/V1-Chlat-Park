"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { periodProblem } from "@/lib/admin/period";

/**
 * The period filter of the admin reports: a plain GET form, so the period is
 * in the address (shareable, the back button works) and the server fetches
 * the numbers.
 *
 * Before the form is sent, the browser checks the dates with the same rules
 * the page and the API use, and says what is wrong in place. `children` are
 * extra fields of the same form (adoption's "trend by").
 */
export function PeriodFilter({
  action,
  from,
  to,
  children,
}: {
  action: string;
  from: string;
  to: string;
  children?: React.ReactNode;
}) {
  const t = useTranslations("admin.period");
  const [error, setError] = useState("");

  function check(event: React.FormEvent<HTMLFormElement>) {
    const data = new FormData(event.currentTarget);
    const problem = periodProblem(String(data.get("from") ?? ""), String(data.get("to") ?? ""));
    if (problem) {
      event.preventDefault();
      setError(t(problem));
    }
  }

  return (
    <form
      method="GET"
      action={action}
      onSubmit={check}
      noValidate
      className="surface mt-6 rounded-lg p-4"
    >
      <div className="flex flex-wrap items-end gap-4">
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          {t("from")}
          <input
            type="date"
            name="from"
            defaultValue={from}
            onChange={() => setError("")}
            aria-invalid={error ? true : undefined}
            className="rounded-md border border-ink-300 px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          {t("to")}
          <input
            type="date"
            name="to"
            defaultValue={to}
            onChange={() => setError("")}
            aria-invalid={error ? true : undefined}
            className="rounded-md border border-ink-300 px-3 py-2"
          />
        </label>
        {children}
        <button
          type="submit"
          className="rounded-md bg-ink-950 px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          {t("apply")}
        </button>
        <a
          href={action}
          className="rounded-md border border-ink-200 px-4 py-2 text-sm font-medium text-ink-700 hover:bg-ink-50"
        >
          {t("reset")}
        </a>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <p className="mt-3 text-xs text-ink-500">{t("hint")}</p>
    </form>
  );
}
