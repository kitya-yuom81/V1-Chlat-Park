"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslations } from "next-intl";

import { resolveDateRange } from "@/lib/admin/format";

const INPUT_CLASS =
  "h-10 w-full rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-900 outline-none placeholder:text-ink-500 focus:border-ink-500 focus:ring-2 focus:ring-ink-100";

/**
 * The bounded date-range filter.
 *
 * It is a plain GET form, so the range lives in the URL and every report is
 * linkable and refreshable. The client-side check mirrors ADMIN-014 — the
 * picker cannot produce a range longer than 366 days — but the API remains
 * the authority: an over-long range that reaches it is still a 400, and the
 * page renders that error.
 *
 * The default dates are passed in from the server rather than computed here,
 * so the server and client render the same inputs (no hydration mismatch).
 */
export function DateRangeFilter({
  from,
  to,
  max,
  submitLabel,
  helpText,
  children,
}: {
  from: string;
  to: string;
  max: string;
  submitLabel: string;
  helpText: string;
  children?: ReactNode;
}) {
  const t = useTranslations("admin.common");
  const [fromValue, setFromValue] = useState(from);
  const [toValue, setToValue] = useState(to);
  const [error, setError] = useState<"invalidRange" | "tooLong" | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const result = resolveDateRange(fromValue, toValue, new Date());

    if (!result.ok) {
      event.preventDefault();
      setError(result.error);
      return;
    }

    setError(null);
  }

  return (
    <form
      method="get"
      onSubmit={handleSubmit}
      className="surface mt-6 rounded-lg p-4"
      role="search"
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-40 flex-col gap-1 text-sm text-ink-700">
          {t("from")}
          <input
            type="date"
            name="from"
            value={fromValue}
            max={toValue || max}
            onChange={(event) => {
              setFromValue(event.target.value);
              setError(null);
            }}
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex min-w-40 flex-col gap-1 text-sm text-ink-700">
          {t("to")}
          <input
            type="date"
            name="to"
            value={toValue}
            min={fromValue || undefined}
            max={max}
            onChange={(event) => {
              setToValue(event.target.value);
              setError(null);
            }}
            className={INPUT_CLASS}
          />
        </label>

        {children}

        <button type="submit" className="btn btn-primary h-10">
          {submitLabel}
        </button>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-danger-500">
          {t(error === "tooLong" ? "dateRangeTooLong" : "dateRangeInvalid")}
        </p>
      ) : null}

      <p className="mt-3 text-xs text-ink-500">{helpText}</p>
    </form>
  );
}
