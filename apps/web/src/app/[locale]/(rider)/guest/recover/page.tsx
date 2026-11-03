import { getTranslations, setRequestLocale } from "next-intl/server";

import { GuestRecoverForm } from "@/components/rider/guest-forms";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { NoticeCard } from "@/components/rider/ui";
import { publicSite, rememberedSiteCode, SITE_UNAVAILABLE } from "@/lib/rider/server";

/** A guest gets their parking back on this phone with the plate and the recovery code. */
export default async function GuestRecoverPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ site?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { site: requested } = await searchParams;
  const site = await publicSite(requested ?? (await rememberedSiteCode()));
  if (site === SITE_UNAVAILABLE) {
    const retry = `/${locale}/guest/recover${requested ? `?site=${encodeURIComponent(requested)}` : ""}`;
    return <RiderProblem locale={locale} kind="unavailable" retryHref={retry} />;
  }
  const t = await getTranslations({ locale, namespace: "rider.recover" });

  return (
    <RiderShell locale={locale} title={t("topTitle")} backHref={`/${locale}/guest`}>
      {site ? (
        <>
          <p className="site-line">{site.name}</p>
          <GuestRecoverForm locale={locale} siteCode={site.code} />
        </>
      ) : (
        <div className="content">
          <NoticeCard tone="amber">{t("noSite")}</NoticeCard>
        </div>
      )}
    </RiderShell>
  );
}
