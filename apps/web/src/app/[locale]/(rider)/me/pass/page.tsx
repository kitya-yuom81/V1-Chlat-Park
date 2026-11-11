import type { SmartPass } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { SmartPassView } from "@/components/rider/smartpass-view";
import { ButtonLink, NoticeCard } from "@/components/rider/ui";
import { memberGet, requireMember } from "@/lib/rider/server";

/** The member's SmartPass(es), from `GET /members/me/smartpass`. */
export default async function SmartPassPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const path = `/${locale}/me/pass`;
  const access = await requireMember(locale, path);
  if (access.kind !== "ok")
    return <RiderProblem locale={locale} kind={access.kind} retryHref={path} />;
  const t = await getTranslations({ locale, namespace: "rider.pass" });
  const passes = await memberGet<{ data: SmartPass[] }>(
    access.token,
    locale,
    path,
    "/members/me/smartpass",
  );
  const pending = access.me.registrations.find((r) => r.status === "PENDING");
  // A motorcycle waiting for the guard shows its SmartPass once both photos
  // are in: the guard's first scan compares them.
  const photosDone = (id: string) => {
    const r = access.me.registrations.find((item) => item.id === id);
    return (
      access.me.member.hasPhoto && (!r || r.role !== "PRIMARY" || r.motorcycle.hasPhoto === true)
    );
  };
  const shown = passes.ok
    ? passes.data.data.filter((p) => p.approved || photosDone(p.registrationId))
    : [];

  return (
    <RiderShell locale={locale} title={t("title")} backHref={`/${locale}/me`} nav="pass">
      {shown.length > 0 ? (
        <SmartPassView passes={shown} name={access.me.member.fullName} />
      ) : (
        <div className="content nav-content">
          <NoticeCard tone="amber" icon="lock">
            {passes.ok ? t("locked") : t("loadFailed")}
          </NoticeCard>
          {pending && (
            <ButtonLink href={`/${locale}/me/registration/${pending.id}`} icon="qr">
              {t("showRegistration")}
            </ButtonLink>
          )}
        </div>
      )}
    </RiderShell>
  );
}
