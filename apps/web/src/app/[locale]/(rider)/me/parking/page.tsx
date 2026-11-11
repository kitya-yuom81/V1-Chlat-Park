import type { FeeQuote } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { LiveDuration } from "@/components/rider/live-duration";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { Badge, ButtonLink, Details, MotorcycleCard, NoticeCard } from "@/components/rider/ui";
import { formatMoney, formatTime } from "@/lib/guard/format";
import { memberGet, requireMember } from "@/lib/rider/server";

const TIME_ZONE = "Asia/Phnom_Penh";

/**
 * Active parking (Figma "Active parking"): how long the motorcycle has been
 * parked, the fee so far from `GET /members/me/sessions/{id}/fee`, and the way
 * out: pay, then the exit pass. A fee of zero skips the payment.
 */
export default async function ActiveParkingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const path = `/${locale}/me/parking`;
  const access = await requireMember(locale, path);
  if (access.kind !== "ok")
    return <RiderProblem locale={locale} kind={access.kind} retryHref={path} />;
  const t = await getTranslations({ locale, namespace: "rider.parking" });
  const session = access.me.activeSession;

  if (!session) {
    return (
      <RiderShell locale={locale} title={t("title")} backHref={`/${locale}/me`} nav={null}>
        <div className="content nav-content centered">
          <h1 className="page-title">{t("noneTitle")}</h1>
          <p>{t("noneBody")}</p>
          <ButtonLink href={`/${locale}/me/pass`} icon="scan">
            {t("openPass")}
          </ButtonLink>
        </div>
      </RiderShell>
    );
  }

  const fee = await memberGet<FeeQuote>(
    access.token,
    locale,
    path,
    `/members/me/sessions/${session.id}/fee`,
  );
  const registration = access.me.registrations.find(
    (r) =>
      r.motorcycle.plateIdOriginal === session.plateIdOriginal &&
      r.motorcycle.plateProvince === session.plateProvince,
  );
  const money = fee.ok ? formatMoney(fee.data.amountMinor, fee.data.currency, locale) : "—";
  const free = fee.ok && fee.data.amountMinor === 0;

  return (
    <RiderShell locale={locale} title={t("title")} backHref={`/${locale}/me`} nav={null}>
      <div className="content">
        <div className="session-hero">
          <div className="row-between">
            <Badge tone="blue">{t("parked")}</Badge>
            <span className="live-time">
              <span /> LIVE
            </span>
          </div>
          <span className="session-label">{t("duration")}</span>
          {session.entryAt ? (
            <LiveDuration since={String(session.entryAt)} />
          ) : (
            <span className="session-time">—</span>
          )}
        </div>
        {registration && (
          <MotorcycleCard
            compact
            plate={registration.motorcycle.plateIdOriginal}
            plateProvince={registration.motorcycle.plateProvince}
            model={`${registration.motorcycle.brand} ${registration.motorcycle.model}`}
            colour={registration.motorcycle.colour}
            status={{ label: t("parked"), tone: "green" }}
          />
        )}
        <div className="section-row">
          <strong>{t("details")}</strong>
        </div>
        <Details
          items={[
            [
              t("entryTime"),
              session.entryAt ? formatTime(session.entryAt, locale, TIME_ZONE) : "—",
            ],
            [t("feeSoFar"), money],
          ]}
        />
        <NoticeCard tone="amber">{free ? t("freeNotice") : t("payNotice")}</NoticeCard>
        <div className="grow" />
        {free ? (
          <ButtonLink href={`/${locale}/me/parking/exit`} icon="shield">
            {t("exitPass")}
          </ButtonLink>
        ) : (
          <ButtonLink href={`/${locale}/me/parking/pay`} icon="card">
            {t("pay", { amount: money })}
          </ButtonLink>
        )}
      </div>
    </RiderShell>
  );
}
