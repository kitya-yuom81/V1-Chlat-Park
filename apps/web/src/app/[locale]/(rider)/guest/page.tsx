import type { FeeQuote } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { GuestCheckInWatcher, GuestRenewButton } from "@/components/rider/guest-forms";
import { RiderIcon } from "@/components/rider/icon";
import { LiveDuration } from "@/components/rider/live-duration";
import { LicencePlate } from "@/components/licence-plate";
import { QrCode } from "@/components/rider/qr-code";
import { SaveQrButton } from "@/components/rider/save-qr-button";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import {
  Badge,
  ButtonLink,
  Details,
  InfoCard,
  Logo,
  NoticeCard,
  SuccessIcon,
} from "@/components/rider/ui";
import { apiFetch } from "@/lib/api/client";
import { formatMoney, formatTime } from "@/lib/guard/format";
import { forgetGuestAction } from "@/lib/rider/actions";
import {
  guestCredential,
  guestEntryQr,
  guestUnavailable,
  loadGuestSession,
  rememberedSiteCode,
} from "@/lib/rider/server";

const TIME_ZONE = "Asia/Phnom_Penh";

/**
 * A guest's parking on this phone, whatever stage it is at (Figma: Guest
 * entry QR → Entry confirmed → Active guest parking → Parking completed):
 *
 * - waiting for the guard → the entry QR (a new one when it runs out); the
 *   page reloads by itself when the guard checks the guest in;
 * - parked → time, fee, and the way to pay or to the exit pass;
 * - done → the summary, and "Done" forgets the guest on this phone.
 *
 * The recovery code is always shown: it is how the guest gets the parking
 * back on another phone.
 */
export default async function GuestParkingPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "rider.guest" });
  const [result, site] = await Promise.all([loadGuestSession(), rememberedSiteCode()]);
  const recoverHref = `/${locale}/guest/recover${site ? `?site=${site}` : ""}`;

  if (guestUnavailable(result)) {
    return <RiderProblem locale={locale} kind="unavailable" retryHref={`/${locale}/guest`} />;
  }
  if (!result || !result.ok) {
    return (
      <RiderShell locale={locale} title={t("title")}>
        <div className="content centered">
          <SuccessIcon error />
          <h1 className="page-title">{result ? t("lostTitle") : t("noneTitle")}</h1>
          <p>{result ? t("lostBody") : t("noneBody")}</p>
          <div className="grow" />
          <ButtonLink href={recoverHref} icon="lock">
            {t("recover")}
          </ButtonLink>
        </div>
      </RiderShell>
    );
  }

  const session = result.data;
  const code = (
    <div className="recovery-code">
      <small>{t("recoveryCode")}</small>
      <strong>{session.recoveryCode}</strong>
      <span>{t("recoveryCodeBody")}</span>
    </div>
  );

  if (session.status === "PENDING_CLAIM") {
    const qr = await guestEntryQr();
    const expired = !qr || Date.parse(qr.expiresAt) <= Date.now();
    return (
      <RiderShell locale={locale} title={t("entryTitle")}>
        <div className="content qr-screen">
          <GuestCheckInWatcher />
          <div className="status-heading">
            <Badge tone={expired ? "red" : "blue"}>{expired ? t("qrExpired") : t("ready")}</Badge>
            <p>{t("singleUse")}</p>
          </div>
          <div className="qr-card guest-entry-card">
            <Logo />
            {qr && <QrCode value={qr.token} faded={expired} label={t("qrLabel")} />}
            <div className="qr-person">
              <LicencePlate number={session.plateIdOriginal} province={session.plateProvince} />
              <span>{session.siteName}</span>
            </div>
          </div>
          {qr && !expired && (
            <SaveQrButton
              value={qr.token}
              title={session.plateIdOriginal}
              subtitle={session.siteName}
              fileName={`chlatpark-guest-${session.plateIdOriginal}`}
            />
          )}
          {expired ? (
            <GuestRenewButton />
          ) : (
            <InfoCard icon="info" title={t("showGuard")} body={t("showGuardBody")} />
          )}
          {code}
        </div>
      </RiderShell>
    );
  }

  if (session.status === "COMPLETED" || session.status === "CANCELLED") {
    return (
      <RiderShell locale={locale} title={t("doneTitle")}>
        <div className="content centered">
          <SuccessIcon />
          <Badge tone="green">{t("doneBadge")}</Badge>
          <h1 className="page-title">{t("doneHeading")}</h1>
          <p>{t("doneBody")}</p>
          <div className="receipt-card full">
            <Details
              items={[
                [t("plate"), session.plateIdOriginal],
                [t("site"), session.siteName],
                [
                  t("entry"),
                  session.entryAt ? formatTime(session.entryAt, locale, TIME_ZONE) : "—",
                ],
              ]}
            />
          </div>
          <div className="grow" />
          <form action={forgetGuestAction}>
            <input type="hidden" name="locale" value={locale} />
            <button type="submit" className="button button-primary">
              <span>{t("done")}</span>
            </button>
          </form>
        </div>
      </RiderShell>
    );
  }

  // Parked (ACTIVE, or leaving).
  const credential = await guestCredential();
  const fee = await apiFetch<FeeQuote>({
    path: "/guest/fee",
    method: "POST",
    body: { credential },
    cache: "no-store",
  }).catch(() => null);
  const paid =
    session.paymentStatus === "PAID" ||
    session.paymentStatus === "EXEMPT" ||
    fee?.amountMinor === 0;
  const money = fee ? formatMoney(fee.amountMinor, fee.currency, locale) : "—";

  return (
    <RiderShell locale={locale} title={t("activeTitle")}>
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
          <span className="muted">{session.siteName}</span>
        </div>
        <div className="guest-plate-card">
          <span className="motor-visual">
            <RiderIcon name="bike" size={25} />
          </span>
          <span>
            <small>{t("plate")}</small>
            <LicencePlate
              number={session.plateIdOriginal}
              province={session.plateProvince}
              size="sm"
            />
          </span>
          <Badge tone={paid ? "green" : "amber"}>{paid ? t("paid") : t("unpaid")}</Badge>
        </div>
        <Details
          items={[
            [t("entry"), session.entryAt ? formatTime(session.entryAt, locale, TIME_ZONE) : "—"],
            [t("feeSoFar"), money],
          ]}
        />
        {code}
        {!paid && <NoticeCard tone="amber">{t("payNotice")}</NoticeCard>}
        <div className="grow" />
        {paid ? (
          <ButtonLink href={`/${locale}/guest/exit`} icon="shield">
            {t("exitPass")}
          </ButtonLink>
        ) : (
          <ButtonLink href={`/${locale}/guest/pay`} icon="card">
            {t("pay", { amount: money })}
          </ButtonLink>
        )}
      </div>
    </RiderShell>
  );
}
