"use client";

import { useActionState, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";

import { FailureMessage } from "@/components/admin/action-form";
import { exportAuditAction } from "@/lib/admin/actions";
import { INITIAL_ACTION_STATE } from "@/lib/admin/action-state";
import { formatDateTime, resolveDateRange } from "@/lib/admin/format";
import { AUDIT_ACTIONS } from "@/lib/admin/types";

const INPUT_CLASS =
  "h-10 w-full rounded-md border border-ink-200 bg-white px-3 text-sm text-ink-900 outline-none focus:border-ink-500 focus:ring-2 focus:ring-ink-100";

/**
 * The audit export.
 *
 * The request is bounded by the same 366-day rule as every platform query and
 * by the API's 100 000-row cap (ADMIN-013). The result is a short-lived,
 * single-purpose download link; the console shows it and never fetches the
 * file itself. The export action is audited by the API.
 */
export function AuditExportForm({ from, to, max }: { from: string; to: string; max: string }) {
  const t = useTranslations("admin.audit");
  const common = useTranslations("admin.common");
  const locale = useLocale();
  const [state, formAction, pending] = useActionState(exportAuditAction, INITIAL_ACTION_STATE);
  const [fromValue, setFromValue] = useState(from);
  const [toValue, setToValue] = useState(to);
  const [rangeError, setRangeError] = useState<"invalidRange" | "tooLong" | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const result = resolveDateRange(fromValue, toValue, new Date());

    if (!result.ok) {
      event.preventDefault();
      setRangeError(result.error);
      return;
    }

    setRangeError(null);
  }

  const params = state.status === "success" ? (state.params ?? {}) : {};

  return (
    <form action={formAction} onSubmit={handleSubmit} className="mt-4 grid gap-3">
      <p className="text-sm text-ink-600">{t("exportDescription")}</p>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col gap-1 text-sm text-ink-700">
          {common("from")}
          <input
            type="date"
            name="from"
            value={fromValue}
            max={toValue || max}
            onChange={(event) => {
              setFromValue(event.target.value);
              setRangeError(null);
            }}
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-sm text-ink-700">
          {common("to")}
          <input
            type="date"
            name="to"
            value={toValue}
            min={fromValue || undefined}
            max={max}
            onChange={(event) => {
              setToValue(event.target.value);
              setRangeError(null);
            }}
            className={INPUT_CLASS}
          />
        </label>

        <label className="flex flex-col gap-1 text-sm text-ink-700">
          {t("action")}
          <select name="action" defaultValue="" className={INPUT_CLASS}>
            <option value="">{t("allActions")}</option>
            {AUDIT_ACTIONS.map((action) => (
              <option key={action} value={action}>
                {action}
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm text-ink-700">
          {t("exportFormat")}
          <select name="format" defaultValue="csv" className={INPUT_CLASS}>
            <option value="csv">{t("csv")}</option>
            <option value="json">{t("json")}</option>
          </select>
        </label>
      </div>

      <p className="text-xs text-ink-500">{t("exportLimit")}</p>

      <div>
        <button type="submit" disabled={pending} className="btn btn-primary disabled:opacity-60">
          {pending ? common("saving") : t("export")}
        </button>
      </div>

      {rangeError ? (
        <p role="alert" className="text-sm text-danger-500">
          {common(rangeError === "tooLong" ? "dateRangeTooLong" : "dateRangeInvalid")}
        </p>
      ) : null}

      {state.status === "error" ? <FailureMessage failure={state.failure} /> : null}

      {state.status === "success" ? (
        <div
          role="status"
          className="rounded-md border border-accent-500/40 bg-accent-400/10 p-4 text-sm text-ink-800"
        >
          <p className="font-semibold text-ink-950">{t("exportResultTitle")}</p>
          <p className="mt-1">{t("exportResultBody", { rows: Number(params["rowCount"] ?? 0) })}</p>
          <p className="mt-2">
            <a
              href={String(params["downloadUrl"] ?? "#")}
              target="_blank"
              rel="noopener noreferrer"
              className="link font-medium"
            >
              {t("download")}
            </a>
          </p>
          <p className="mt-1 text-xs text-ink-600">
            {t("expiresAt", {
              date: formatDateTime(String(params["expiresAt"] ?? ""), locale),
            })}
          </p>
        </div>
      ) : null}
    </form>
  );
}
