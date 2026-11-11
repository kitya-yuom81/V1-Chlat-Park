import { z } from "zod";

/**
 * Cambodia's 25 plate provinces (Phnom Penh and the 24 provinces). A plate is
 * the province **and** the number: "1AB-2345" can exist in Phnom Penh and in
 * Siem Reap at the same time, so the pair is what identifies a motorcycle.
 *
 * Phnom Penh comes first (the default); the rest are A–Z.
 */
export const PROVINCES = [
  { code: "PP", en: "Phnom Penh", km: "ភ្នំពេញ" },
  { code: "BMC", en: "Banteay Meanchey", km: "បន្ទាយមានជ័យ" },
  { code: "BTB", en: "Battambang", km: "បាត់ដំបង" },
  { code: "KCM", en: "Kampong Cham", km: "កំពង់ចាម" },
  { code: "KCN", en: "Kampong Chhnang", km: "កំពង់ឆ្នាំង" },
  { code: "KSP", en: "Kampong Speu", km: "កំពង់ស្ពឺ" },
  { code: "KTM", en: "Kampong Thom", km: "កំពង់ធំ" },
  { code: "KPT", en: "Kampot", km: "កំពត" },
  { code: "KDL", en: "Kandal", km: "កណ្ដាល" },
  { code: "KEP", en: "Kep", km: "កែប" },
  { code: "KKG", en: "Koh Kong", km: "កោះកុង" },
  { code: "KRT", en: "Kratie", km: "ក្រចេះ" },
  { code: "MDK", en: "Mondulkiri", km: "មណ្ឌលគិរី" },
  { code: "OMC", en: "Oddar Meanchey", km: "ឧត្ដរមានជ័យ" },
  { code: "PLN", en: "Pailin", km: "ប៉ៃលិន" },
  { code: "SHV", en: "Preah Sihanouk", km: "ព្រះសីហនុ" },
  { code: "PVH", en: "Preah Vihear", km: "ព្រះវិហារ" },
  { code: "PVG", en: "Prey Veng", km: "ព្រៃវែង" },
  { code: "PST", en: "Pursat", km: "ពោធិ៍សាត់" },
  { code: "RTK", en: "Ratanakiri", km: "រតនគិរី" },
  { code: "SRP", en: "Siem Reap", km: "សៀមរាប" },
  { code: "STG", en: "Stung Treng", km: "ស្ទឹងត្រែង" },
  { code: "SVR", en: "Svay Rieng", km: "ស្វាយរៀង" },
  { code: "TKO", en: "Takeo", km: "តាកែវ" },
  { code: "TBK", en: "Tbong Khmum", km: "ត្បូងឃ្មុំ" },
] as const;

export type ProvinceCode = (typeof PROVINCES)[number]["code"];

const CODES = PROVINCES.map((p) => p.code) as [ProvinceCode, ...ProvinceCode[]];

/** The default when nobody chose a province (most AUPP riders). */
export const DEFAULT_PROVINCE: ProvinceCode = "PP";

/** A province code, e.g. `PP`. */
export const ProvinceSchema = z.enum(CODES);

/** A province a rider may leave out — Phnom Penh then. */
export const OptionalProvinceSchema = ProvinceSchema.default(DEFAULT_PROVINCE);

/** The province's name in English or Khmer; unknown codes fall back to the code. */
export function provinceName(code: string, locale: string): string {
  const found = PROVINCES.find((p) => p.code === code);
  if (!found) return code;
  return locale === "km" ? found.km : found.en;
}

/**
 * A plate number as it is painted: `1jy 4371` → `1JY-4371`. The dash goes
 * before the last four digits when there is something before them; anything
 * else is only upper-cased and cleaned.
 */
export function formatPlateNumber(raw: string): string {
  const clean = raw
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "");
  const match = /^(.*\D)(\d{4})$/u.exec(clean);
  return match ? `${match[1]}-${match[2]}` : clean;
}
