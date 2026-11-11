import type { PlateParking } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { LicencePlate } from "@/components/licence-plate";
import { PayFlow } from "@/components/rider/pay-flow";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { Details, NoticeCard, SuccessIcon, Badge } from "@/components/rider/ui";
import { formatMoney } from "@/lib/guard/format";
import { plateLookupAction } from "@/lib/rider/actions";
import { tidyPlate } from "@/lib/rider/codes";

import { PlateForm } from "../plate-form";

/**
 * Pay by plate (the "Pay here" poster on the wall): the site comes from the
 * poster, the rider types the plate, and the page shows that parking's fee
 * and a KHQR. Nothing private is shown — no name, no phone. Paying only
 * settles the fee; at the exit the rider still shows their own QR.
 */
export default async function PlatePayPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ site?: string; plate?: string; province?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { site = "", plate: rawPlate = "", province = "PP" } = await searchParams;
  const plate = tidyPlate(rawPlate);
  const t = await getTranslations({ locale, namespace: "rider.wall" });
  const te = await getTranslations({ locale, namespace: "rider.errors" });
  const back = `/${locale}/pay${site ? `?site=${encodeURIComponent(site)}` : ""}`;

  const result = await plateLookupAction(site, plate, province);
  if (!result.ok && (result.code === "SERVICE_UNAVAILABLE" || result.code === "INTERNAL_ERROR")) {
    const retry = `/${locale}/pay/plate?site=${encodeURIComponent(site)}&plate=${encodeURIComponent(plate)}&province=${encodeURIComponent(province)}`;
    return <RiderProblem locale={locale} kind="unavailable" retryHref={retry} />;
  }

  if (!result.ok) {
    return (
      <RiderShell locale={locale} title={t("title")} backHref={back}>
        <div className="content">
          <NoticeCard tone="red">
            {result.code === "RATE_LIMITED" ? te("rateLimited") : t("notFound", { plate })}
          </NoticeCard>
          <PlateForm
            locale={locale}
            siteCode={site}
            defaultPlate={plate}
            defaultProvince={province}
          />
        </div>
      </RiderShell>
    );
  }

  const parking: PlateParking = result.data;
  const money = formatMoney(parking.fee.amountMinor, parking.fee.currency, locale);
  const summary = (
    <>
      <div className="plate-center">
        <LicencePlate number={parking.plateIdOriginal} province={parking.plateProvince} />
      </div>
      <Details
        items={[
          [t("site"), parking.siteName],
          [
            t("duration"),
            `${Math.floor(parking.durationMinutes / 60)}h ${parking.durationMinutes % 60}m`,
          ],
          [t("fee"), money],
        ]}
      />
    </>
  );

  if (parking.paid || parking.fee.amountMinor === 0) {
    return (
      <RiderShell locale={locale} title={t("title")} backHref={back}>
        <div className="content centered">
          <SuccessIcon />
          <Badge tone="green">{t("paidBadge")}</Badge>
          <h1 className="page-title">{t("paidTitle")}</h1>
          <p>{t("paidBody")}</p>
          <div className="receipt-card">{summary}</div>
        </div>
      </RiderShell>
    );
  }

  return (
    <RiderShell locale={locale} title={t("title")} backHref={back}>
      <div className="content plate-summary">{summary}</div>
      <PayFlow
        mode="plate"
        sessionId={null}
        siteCode={site}
        locale={locale}
        plate={parking.plateIdOriginal}
        plateProvince={parking.plateProvince}
        siteName={parking.siteName}
        exitHref={back}
        backHref={back}
      />
    </RiderShell>
  );
}
