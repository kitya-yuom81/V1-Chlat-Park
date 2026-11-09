import { getTranslations, setRequestLocale } from "next-intl/server";

import { RiderIcon } from "@/components/rider/icon";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { InfoCard, NoticeCard } from "@/components/rider/ui";
import { publicSite, SITE_UNAVAILABLE } from "@/lib/rider/server";

import { PlateForm } from "./plate-form";

/**
 * The "Pay here" wall poster: `/en/pay?site=…`.
 *
 * One thing only: type the plate, find the parking, pay. Members who want
 * their own parking page, and guests who lost their phone, are helped by the
 * guard at the gate (sign in on this phone, guest recovery) — those links are
 * not on the poster, to keep it simple.
 */
export default async function WallPayPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ site?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { site: code } = await searchParams;
  const site = await publicSite(code);
  if (site === SITE_UNAVAILABLE) {
    const retry = `/${locale}/pay${code ? `?site=${encodeURIComponent(code)}` : ""}`;
    return <RiderProblem locale={locale} kind="unavailable" retryHref={retry} />;
  }
  const t = await getTranslations({ locale, namespace: "rider.wall" });

  return (
    <RiderShell locale={locale} title={t("title")}>
      <div className="content wall-payment-content">
        <span className="flow-label">{t("label")}</span>
        <div className="intro compact-intro">
          <span className="section-icon">
            <RiderIcon name="card" size={24} />
          </span>
          <h1 className="page-title">{t("heading")}</h1>
          <p>{t("body")}</p>
        </div>
        {site ? (
          <>
            <InfoCard icon="card" title={t("plateTitle")} body={t("plateBody")} />
            <PlateForm locale={locale} siteCode={site.code} />
          </>
        ) : (
          <NoticeCard tone="amber">{t("noSite")}</NoticeCard>
        )}
      </div>
    </RiderShell>
  );
}
