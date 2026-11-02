type BadgeTone = "success" | "neutral" | "danger" | "warning";

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: "bg-green-50 text-green-700",
  neutral: "bg-ink-100 text-ink-700",
  danger: "bg-red-50 text-red-700",
  warning: "bg-amber-50 text-amber-800",
};

/** A small status pill. The label is always translated by the caller. */
export function StatusBadge({ label, tone }: { label: string; tone: BadgeTone }) {
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${TONE_CLASSES[tone]}`}
    >
      {label}
    </span>
  );
}
