import type { Route } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { GuestStartForm } from "@/components/rider/guest-forms";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { NoticeCard } from "@/components/rider/ui";
import {
  guestUnavailable,
  loadGuestSession,
  publicSite,
  SITE_UNAVAILABLE,
} from "@/lib/rider/server";

/** A guest parks: the plate, under the poster of `?site=`. */
export default async function GuestStartPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ site?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { site: code } = await searchParams;
  const [site, current] = await Promise.all([publicSite(code), loadGuestSession()]);
  if (site === SITE_UNAVAILABLE || guestUnavailable(current)) {
    const retry = `/${locale}/guest/start${code ? `?site=${encodeURIComponent(code)}` : ""}`;
    return <RiderProblem locale={locale} kind="unavailable" retryHref={retry} />;
  }
  // Already parked as a guest on this phone: back to that parking.
  if (current?.ok && current.data.status !== "COMPLETED" && current.data.status !== "CANCELLED") {
    redirect(`/${locale}/guest` as Route);
  }
  const t = await getTranslations({ locale, namespace: "rider.guestStart" });

  return (
    <RiderShell
      locale={locale}
      title={t("topTitle")}
      backHref={site ? `/${locale}/p/${site.code}` : undefined}
    >
      {site && site.status === "active" ? (
        <>
          <p className="site-line">
            {site.name} · {site.priceSummary}
          </p>
          <GuestStartForm locale={locale} siteCode={site.code} />
        </>
      ) : (
        <div className="content">
          <NoticeCard tone="amber">{t("noSite")}</NoticeCard>
        </div>
      )}
    </RiderShell>
  );
}
