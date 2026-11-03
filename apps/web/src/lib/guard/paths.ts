/**
 * Addresses inside the guard tablet. Pure — used by server pages and client
 * components alike.
 */

/** The scan modes of the tablet's scanner. */
export const SCAN_MODES = ["entry", "exit", "registration", "device"] as const;
export type ScanMode = (typeof SCAN_MODES)[number];

/** `?mode=` → a scan mode; anything else is entry, the most common scan. */
export function scanModeFrom(value: string | undefined | null): ScanMode {
  return (SCAN_MODES as readonly string[]).includes(value ?? "") ? (value as ScanMode) : "entry";
}

/** `/en/guard/scan?site=…&mode=entry` from the parts; empty values are left out. */
export function guardHref(
  locale: string,
  page: string,
  query: Record<string, string | undefined | null> = {},
): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  const text = params.toString();
  return `/${locale}/guard${page}${text ? `?${text}` : ""}`;
}
