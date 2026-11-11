import { PROVINCES } from "@chlat/contracts";
import { getTranslations } from "next-intl/server";

import { RiderIcon } from "@/components/rider/icon";

/**
 * The plate box of the "Pay here" wall poster: a plain form (it works before
 * the page's script has loaded) that opens `/pay/plate?site=…&plate=…`.
 */
export async function PlateForm({
  locale,
  siteCode,
  defaultPlate = "",
  defaultProvince = "PP",
}: {
  locale: string;
  siteCode: string;
  defaultPlate?: string;
  defaultProvince?: string;
}) {
  const t = await getTranslations({ locale, namespace: "rider.wall" });
  const tp = await getTranslations({ locale, namespace: "rider.plate" });
  return (
    <form className="plate-pay-form" action={`/${locale}/pay/plate`} method="get">
      <input type="hidden" name="site" value={siteCode} />
      <label className="field">
        <span className="field-label">{t("plateLabel")}</span>
        <span className="input-wrap">
          <input
            name="plate"
            defaultValue={defaultPlate}
            placeholder="2AB-1234"
            autoCapitalize="characters"
            autoComplete="off"
            required
            minLength={2}
            maxLength={16}
          />
        </span>
      </label>
      <label className="field">
        <span className="field-label">{tp("province")}</span>
        <span className="input-wrap select-wrap">
          <select name="province" defaultValue={defaultProvince}>
            {PROVINCES.map((p) => (
              <option key={p.code} value={p.code}>
                {locale === "km" ? `${p.km} · ${p.en}` : `${p.en} · ${p.km}`}
              </option>
            ))}
          </select>
        </span>
      </label>
      <button className="button button-primary" type="submit">
        <RiderIcon name="card" size={18} />
        <span>{t("plateCta")}</span>
      </button>
    </form>
  );
}
