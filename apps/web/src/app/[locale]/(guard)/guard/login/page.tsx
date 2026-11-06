import { getTranslations, setRequestLocale } from "next-intl/server";

import { Icon } from "@/components/guard/icon";
import { Brand, StatusPill } from "@/components/guard/ui";
import { safeNextPath } from "@/lib/auth/cookie-options";

import GuardLoginForm from "./login-form";
import { LangToggle } from "@/components/lang-toggle";

/**
 * The guard sign-in (Figma "Guard Login"): Guard ID and password.
 *
 * The form posts to a server action that calls `POST /auth/login` with the
 * Guard ID; the tokens go into HttpOnly cookies and the tablet opens. One
 * message for every failure — the API never says whether a Guard ID exists.
 */
export default async function GuardLoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "guard.login" });
  const { next } = await searchParams;
  const target = safeNextPath(next ?? `/${locale}/guard`, locale);

  return (
    <div className="login-screen">
      <div className="login-hero">
        <div className="hero-overlay" />
        <div className="hero-top">
          <Brand light />
          <div className="hero-tools">
            <StatusPill tone="neutral">
              <Icon name="shield" size={14} /> {t("secure")}
            </StatusPill>
            <LangToggle className="lang-toggle lang-toggle-dark" />
          </div>
        </div>
        <div className="hero-copy">
          <span className="hero-kicker">{t("kicker")}</span>
          <h1>
            {t("heroTitle")}
            <br />
            {t("heroTitle2")}
          </h1>
          <p>{t("heroBody")}</p>
        </div>
      </div>
      <GuardLoginForm
        locale={locale}
        next={target.startsWith(`/${locale}/guard`) ? target : `/${locale}/guard`}
        labels={{
          eyebrow: t("eyebrow"),
          title: t("title"),
          guardId: t("guardId"),
          password: t("password"),
          show: t("show"),
          hide: t("hide"),
          submit: t("submit"),
          submitting: t("submitting"),
          invalid: t("invalid"),
          suspended: t("suspended"),
          rateLimited: t("rateLimited"),
          unavailable: t("unavailable"),
          staffLink: t("staffLink"),
        }}
      />
    </div>
  );
}
