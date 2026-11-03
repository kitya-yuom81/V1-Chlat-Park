/**
 * Plate normalization (ADR-007).
 *
 * A plate is typed by a guard on a phone keyboard, in a hurry. "AB-123",
 * "ab 123", "AB123" and " AB-123 " are the same motorcycle, so the system
 * compares a **normalized** form and keeps the original next to it.
 *
 * The rules, in order:
 *
 * 1. Trim the leading and trailing whitespace.
 * 2. Collapse runs of internal whitespace into one space.
 * 3. Uppercase, locale-independently. Khmer is unaffected.
 * 4. Strip the separators that carry no meaning: spaces and hyphens.
 * 5. Keep everything else verbatim — Khmer letters, Latin letters, digits.
 *
 * It never transliterates: Khmer stays Khmer. A plate that normalizes to
 * nothing (only spaces and hyphens) is invalid.
 *
 * This is the **only** implementation. The API, the web app (the preview the
 * guard sees before confirming) and, later, the local authority all import it
 * from here, so storage and comparison can never disagree.
 */

/** Spaces of every kind (including the no-break space) and hyphen-like dashes. */
const SEPARATORS = /[\s\u00A0\u2010-\u2015\u2212-]+/gu;

/** Thrown when a plate has nothing meaningful left after normalization. */
export class InvalidPlateError extends Error {
  constructor(readonly input: string) {
    super("The plate is empty after removing spaces and hyphens.");
    this.name = "InvalidPlateError";
  }
}

/**
 * Normalize a plate, or return `null` when nothing meaningful remains.
 *
 * ```ts
 * normalizePlateOrNull("  ab-123  ") // "AB123"
 * normalizePlateOrNull("សិទ 123")    // "សិទ123"
 * normalizePlateOrNull("---")        // null
 * ```
 */
export function normalizePlateOrNull(raw: string): string | null {
  // Steps 1 and 2 are implied by step 4 (every space is removed), but they
  // are kept explicit so the code reads like the ADR.
  const trimmed = raw.trim().replace(/\s+/gu, " ");

  // `toUpperCase()` with no locale is the locale-independent mapping: no
  // Turkish dotted-I surprise. Khmer has no case, so it passes through.
  const upper = trimmed.toUpperCase();

  const normalized = upper.replace(SEPARATORS, "").normalize("NFC");

  return normalized.length > 0 ? normalized : null;
}

/**
 * Normalize a plate.
 *
 * @throws {InvalidPlateError} when the plate is only spaces and hyphens.
 */
export function normalizePlate(raw: string): string {
  const normalized = normalizePlateOrNull(raw);
  if (normalized === null) {
    throw new InvalidPlateError(raw);
  }
  return normalized;
}

/** Are two typed plates the same plate? */
export function isSamePlate(a: string, b: string): boolean {
  const left = normalizePlateOrNull(a);
  return left !== null && left === normalizePlateOrNull(b);
}
