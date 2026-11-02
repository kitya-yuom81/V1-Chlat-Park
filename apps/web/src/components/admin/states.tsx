/**
 * The console's empty, error and notice states.
 *
 * Every panel renders one of these instead of a blank region: an operator who
 * sees nothing cannot tell whether the product is unused or the query failed.
 */

/** A region with no rows — not an error. */
export function EmptyState({ title, message }: { title: string; message?: string }) {
  return (
    <div role="status" className="p-8 text-center">
      <h3 className="font-medium text-ink-900">{title}</h3>
      {message ? <p className="mx-auto mt-1 max-w-md text-sm text-ink-600">{message}</p> : null}
    </div>
  );
}

/**
 * A failed read.
 *
 * The message is always the console's own catalogue string, chosen from the
 * API's stable `error.code` — never the API's human wording and never a raw
 * error object (docs/admin-api-contract.md §3.3). The request id is surfaced
 * so a support request can be traced.
 */
export function ErrorState({
  title,
  message,
  details,
  requestId,
  requestIdLabel,
}: {
  title: string;
  message: string;
  details?: string;
  requestId?: string;
  requestIdLabel?: string;
}) {
  return (
    <div
      role="alert"
      className="rounded-lg border border-danger-500/40 bg-danger-500/5 p-5 text-sm text-ink-800"
    >
      <h3 className="font-semibold text-ink-950">{title}</h3>
      <p className="mt-1">{message}</p>
      {details ? <p className="mt-2 text-ink-600">{details}</p> : null}
      {requestId ? (
        <p className="mt-3 font-mono text-xs text-ink-500">
          {requestIdLabel ?? "request"}: {requestId}
        </p>
      ) : null}
    </div>
  );
}

/** A warning that must stay visible — the uncaptured-payment banner. */
export function WarningBanner({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="rounded-lg border border-warn-500/60 bg-amber-50 p-4 text-sm text-amber-950"
    >
      <p className="font-semibold">{title}</p>
      <div className="mt-1">{children}</div>
    </div>
  );
}
