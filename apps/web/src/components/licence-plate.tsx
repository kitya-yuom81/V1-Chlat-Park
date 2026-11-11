import { formatPlateNumber, PROVINCES } from "@chlat/contracts";

/**
 * A plate drawn like the real Cambodian one: the province in Khmer on top,
 * the number in the middle, the province in English underneath. Used where
 * one motorcycle is shown (a QR card, a guard's check); tables and lists
 * keep the plain text.
 */
export function LicencePlate({
  number,
  province,
  size = "md",
}: {
  number: string;
  /** The province code; an unknown one is shown as Cambodia. */
  province?: string | null;
  size?: "sm" | "md" | "lg";
}) {
  const found = PROVINCES.find((p) => p.code === province);
  const km = found?.km ?? "កម្ពុជា";
  const en = (found?.en ?? "Cambodia").toUpperCase();
  const plate = formatPlateNumber(number);
  return (
    <span className={`cp-plate cp-plate-${size}`} role="img" aria-label={`${plate}, ${en}`}>
      <span className="cp-plate-km" lang="km">
        {km}
      </span>
      <strong className="cp-plate-number">{plate}</strong>
      <span className="cp-plate-en">{en}</span>
    </span>
  );
}
