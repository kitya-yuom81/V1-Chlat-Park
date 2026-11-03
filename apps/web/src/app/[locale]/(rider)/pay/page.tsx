import type { Route } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { GuestRecoverForm } from "@/components/rider/guest-forms";
import { RiderIcon } from "@/components/rider/icon";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { ButtonLink, InfoCard } from "@/components/rider/ui";
import {
  guestUnavailable,
  loadGuestSession,
  memberSignedIn,
  publicSite,
  SITE_UNAVAILABLE,
} from "@/lib/rider/server";

/**
 * The payment wall QR (Figma "QR Wall Payment Flow"): `/en/pay?site=…`.
 *
 * A member signed in on this phone goes straight to their parking; a guest
 * parked on this phone goes to theirs. Anyone else chooses: a member signs
 * in, a guest finds the parking with the plate and the recovery code — the
 * plate alone is never enough.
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
  if (await memberSignedIn()) redirect(`/${locale}/me/parking` as Route);
  const guest = await loadGuestSession();
  if (guest?.ok && guest.data.status === "ACTIVE") redirect(`/${locale}/guest` as Route);
  const site = await publicSite(code);
  if (site === SITE_UNAVAILABLE || guestUnavailable(guest)) {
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
        <InfoCard icon="user" title={t("memberTitle")} body={t("memberBody")} />
        <ButtonLink href={`/${locale}/signin?next=/${locale}/me/parking`} icon="phone">
          {t("memberCta")}
        </ButtonLink>
      </div>
      {site && (
        <>
          <div className="section-row wall-divider">
            <strong>{t("guestTitle")}</strong>
          </div>
          <GuestRecoverForm locale={locale} siteCode={site.code} />
        </>
      )}
    </RiderShell>
  );
}
