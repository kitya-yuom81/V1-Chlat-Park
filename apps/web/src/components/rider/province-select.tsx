"use client";

import { PROVINCES } from "@chlat/contracts";
import { useTranslations } from "next-intl";

/** The plate's province: all 25, Phnom Penh first (the default). */
export function ProvinceSelect({
  value,
  onChange,
  locale,
}: {
  value: string;
  onChange: (code: string) => void;
  locale: string;
}) {
  const t = useTranslations("rider.plate");
  return (
    <label className="field">
      <span className="field-label">{t("province")}</span>
      <span className="input-wrap select-wrap">
        <select name="province" value={value} onChange={(event) => onChange(event.target.value)}>
          {PROVINCES.map((p) => (
            <option key={p.code} value={p.code}>
              {locale === "km" ? `${p.km} · ${p.en}` : `${p.en} · ${p.km}`}
            </option>
          ))}
        </select>
      </span>
    </label>
  );
}
