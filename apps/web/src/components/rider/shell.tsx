import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { LangToggle } from "../lang-toggle";
import { BottomNav, SiteHeader, TopBar, type NavKey } from "./ui";

/**
 * The frame of every rider page (the prototype's PhoneShell): on a phone the
 * page fills the screen; on a wide screen the dark site header and a top
 * navigation appear. `nav` shows the member's bottom navigation; `title`
 * shows the white top bar with "back".
 */
export async function RiderShell({
  locale,
  title,
  backHref,
  nav,
  bare = false,
  langToggle = true,
  children,
}: {
  locale: string;
  title?: string;
  backHref?: string;
  /** The member's navigation, with this item active (`null`: none active). */
  nav?: NavKey | null;
  /** No header at all (the welcome page draws its own). */
  bare?: boolean;
  /** `false` when the page puts the language button in its own header. */
  langToggle?: boolean;
  children: ReactNode;
}) {
  const t = await getTranslations({ locale, namespace: "rider.common" });
  const labels = {
    home: t("navHome"),
    pass: t("navPass"),
    history: t("navHistory"),
    profile: t("navProfile"),
  };
  const withNav = nav !== undefined;

  return (
    <main className="app-shell">
      <div className="phone-frame">
        {!bare && <SiteHeader portal={t("portal")} campus={t("campus")} secure={t("secure")} />}
        {!bare && title ? (
          <TopBar
            title={title}
            backHref={backHref}
            backLabel={t("back")}
            trailing={<LangToggle />}
          />
        ) : (
          // Pages without a top bar (the poster) still get the button.
          langToggle && (
            <div className="lang-float">
              <LangToggle />
            </div>
          )
        )}
        {withNav && (
          <BottomNav locale={locale} active={nav} labels={labels} className="desktop-nav" />
        )}
        <div className="screen-transition">{children}</div>
        {withNav && (
          <BottomNav locale={locale} active={nav} labels={labels} className="mobile-nav" />
        )}
      </div>
    </main>
  );
}

/** A whole page that cannot open: the API is down, or this is not a member account. */
export async function RiderProblem({
  locale,
  kind,
  retryHref,
}: {
  locale: string;
  kind: "unavailable" | "notMember" | "notFound";
  retryHref: string;
}) {
  const t = await getTranslations({ locale, namespace: "rider.common" });
  return (
    <RiderShell locale={locale}>
      <div className="content centered" role="alert">
        <div className="success-icon error-icon" aria-hidden="true">
          !
        </div>
        <div className="page-title">{t(`${kind}Title`)}</div>
        <p>{t(`${kind}Body`)}</p>
        <div className="grow" />
        <a
          className="button button-primary"
          href={kind === "unavailable" ? retryHref : `/${locale}/signin`}
        >
          <span>{kind === "unavailable" ? t("tryAgain") : t("goSignIn")}</span>
        </a>
      </div>
    </RiderShell>
  );
}
