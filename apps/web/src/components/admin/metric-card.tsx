import type { ReactNode } from "react";

/** The tone of a metric's value. */
type MetricTone = "neutral" | "positive" | "warning" | "danger";

const TONE_CLASSES: Record<MetricTone, string> = {
  neutral: "text-ink-950",
  positive: "text-accent-700",
  warning: "text-warn-500",
  danger: "text-danger-500",
};

/**
 * One figure in a panel.
 *
 * `note` carries the definition — "a count, not an amount", "leakage, never
 * included in collected" — so the number cannot be read as something it is
 * not. The console never labels an aggregate as a total across currencies.
 */
export function MetricCard({
  label,
  value,
  note,
  tone = "neutral",
  emphasis = false,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  tone?: MetricTone;
  emphasis?: boolean;
}) {
  return (
    <article
      className={
        emphasis
          ? "surface rounded-lg border-ink-300 p-5 shadow-sm"
          : "surface rounded-lg p-5"
      }
    >
      <p className="text-sm font-medium text-ink-600">{label}</p>
      <p className={`mt-3 text-3xl font-semibold tabular-nums ${TONE_CLASSES[tone]}`}>{value}</p>
      {note ? <p className="mt-2 text-xs leading-relaxed text-ink-500">{note}</p> : null}
    </article>
  );
}
