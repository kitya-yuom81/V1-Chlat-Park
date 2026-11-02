"use client";

import { useActionState, type ReactNode } from "react";
import { useTranslations } from "next-intl";

import { INITIAL_ACTION_STATE, type ActionState } from "@/lib/admin/action-state";
import type { AdminFailure } from "@/lib/admin/errors";

/** The server-action signature the forms use. */
export type AdminAction = (state: ActionState, formData: FormData) => Promise<ActionState>;

/** The inline failure message, chosen from the API's stable error code. */
export function FailureMessage({ failure }: { failure: AdminFailure }) {
  const t = useTranslations("admin.errors");

  return (
    <div
      role="alert"
      className="mt-3 rounded-md border border-danger-500/40 bg-danger-500/5 p-3 text-sm text-ink-800"
    >
      <p>{t(failure.key)}</p>
      {failure.details ? <p className="mt-1 text-ink-600">{failure.details}</p> : null}
      {failure.requestId ? (
        <p className="mt-2 font-mono text-xs text-ink-500">
          {t("requestId", { id: failure.requestId })}
        </p>
      ) : null}
    </div>
  );
}

/**
 * A form wired to a server action.
 *
 * The form posts through `useActionState`, so it works without client-side
 * JavaScript state for the request itself. The button is disabled while the
 * action is in flight, and the result — success or a mapped failure — is
 * rendered next to the fields. A successful mutation revalidates the console
 * on the server, so the list behind the form refreshes.
 */
export function ActionForm({
  action,
  submitLabel,
  children,
  className = "mt-4 grid gap-3",
}: {
  action: AdminAction;
  submitLabel: string;
  children: ReactNode;
  className?: string;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL_ACTION_STATE);
  const t = useTranslations("admin");

  return (
    <form action={formAction} className={className}>
      {children}

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className="btn btn-primary disabled:opacity-60">
          {pending ? t("common.saving") : submitLabel}
        </button>
      </div>

      {state.status === "success" ? (
        <p role="status" className="text-sm text-accent-700">
          {t(`actions.${state.code}`, state.params ?? {})}
        </p>
      ) : null}

      {state.status === "error" ? <FailureMessage failure={state.failure} /> : null}
    </form>
  );
}
