/**
 * The Chlat Park brand lock-up: the mark and the wordmark.
 *
 * The mark is the gate/arch glyph the guard tablet already uses, so the
 * product has one identity until a final logo is supplied. It is an inline
 * SVG rather than an image so it stays crisp at any size and needs no asset.
 */
export function Brand({ tone = "dark" }: { tone?: "dark" | "light" }) {
  const light = tone === "light";

  return (
    <span className="inline-flex items-center gap-2.5">
      <span
        className="grid size-8 shrink-0 place-items-center rounded-[10px] bg-[#2563eb] text-white shadow-[0_6px_16px_rgba(37,99,235,0.25)] sm:size-9 sm:rounded-[11px]"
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
          <path d="M6 17.5V10a6 6 0 0 1 12 0v7.5" />
          <path d="M4 17.5h16M8 14h8M9 21h6" />
        </svg>
      </span>
      <span
        className={`text-[0.9375rem] font-bold tracking-tight sm:text-[1.0625rem] ${
          light ? "text-white" : "text-ink-900"
        }`}
      >
        Chlat <span className={light ? "text-blue-300" : "text-[#2563eb]"}>Park</span>
      </span>
    </span>
  );
}
