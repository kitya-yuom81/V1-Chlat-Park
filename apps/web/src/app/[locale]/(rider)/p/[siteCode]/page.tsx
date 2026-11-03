import { getTranslations, setRequestLocale } from "next-intl/server";

import { RiderIcon } from "@/components/rider/icon";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { Logo } from "@/components/rider/ui";
import { loadGuestSession, memberSignedIn, publicSite, SITE_UNAVAILABLE } from "@/lib/rider/server";

/**
 * Where the parking poster's QR leads: `/en/p/aupp-main-gate` (Figma
 * "Welcome"). The rider's phone camera opens it; the page shows the site and
 * its price, then: register as a member, continue as a guest, or sign in on
 * this phone. A member already signed in, or a guest already parked, is
 * offered the way back to their parking first.
 */
export default async function PosterLandingPage({
  params,
}: {
  params: Promise<{ locale: string; siteCode: string }>;
}) {
  const { locale, siteCode } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "rider.welcome" });
  const [site, member, guest] = await Promise.all([
    publicSite(siteCode),
    memberSignedIn(),
    loadGuestSession(),
  ]);
  if (site === SITE_UNAVAILABLE) {
    return (
      <RiderProblem locale={locale} kind="unavailable" retryHref={`/${locale}/p/${siteCode}`} />
    );
  }
  const guestParked =
    guest?.ok && guest.data.status !== "COMPLETED" && guest.data.status !== "CANCELLED";

  return (
    <RiderShell locale={locale} bare>
      <div className="welcome">
        <div className="welcome-image welcome-gradient" />
        <div className="welcome-overlay" />
        <div className="welcome-top">
          <Logo light />
        </div>
        <div className="hero-bike">
          <span className="hero-orbit" />
          <RiderIcon name="bike" size={116} />
          <span className="secure-pill">
            <RiderIcon name="shield" size={15} /> {t("safe")}
          </span>
        </div>
        <div className="welcome-card">
          {site ? (
            <span className="welcome-site">
              <RiderIcon name="pin" size={14} /> {site.name} · {site.priceSummary}
            </span>
          ) : (
            <span className="welcome-site welcome-site-unknown" role="alert">
              {t("unknownSite")}
            </span>
          )}
          <span className="welcome-kicker">{t("kicker")}</span>
          <h1 className="display-title">{t("title")}</h1>
          <p>{t("body")}</p>
          {member && (
            <a className="button button-primary" href={`/${locale}/me`}>
              <RiderIcon name="parking" size={18} />
              <span>{t("goToParking")}</span>
            </a>
          )}
          {!member && guestParked && (
            <a className="button button-primary" href={`/${locale}/guest`}>
              <RiderIcon name="parking" size={18} />
              <span>{t("continueGuest")}</span>
            </a>
          )}
          {!member && (
            <>
              <a
                className="button button-primary"
                href={`/${locale}/join${site ? `?site=${site.code}` : ""}`}
              >
                <RiderIcon name="zap" size={18} />
                <span>{t("getStarted")}</span>
              </a>
              {site && site.status === "active" && (
                <a
                  className="button button-secondary"
                  href={`/${locale}/guest/start?site=${site.code}`}
                >
                  <span>{t("guest")}</span>
                </a>
              )}
              <a className="welcome-payment-link" href={`/${locale}/signin`}>
                {t("signIn")}
                <RiderIcon name="chevron" size={14} />
              </a>
            </>
          )}
        </div>
      </div>
    </RiderShell>
  );
}
