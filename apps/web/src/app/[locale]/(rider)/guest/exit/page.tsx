import type { Route } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { ExitQrView } from "@/components/rider/exit-qr-view";
import { RiderShell } from "@/components/rider/shell";
import { guestEntryQr, loadGuestSession, rememberedSiteCode } from "@/lib/rider/server";

/**
 * A guest's QR for the exit: the same QR they showed at the entry, valid until
 * check-out (ADR-014, one QR). A phone without it (a recovery, cleared
 * cookies) gets a new one with one tap; the old one then stops working.
 */
export default async function GuestExitPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [result, site, qr] = await Promise.all([
    loadGuestSession(),
    rememberedSiteCode(),
    guestEntryQr(),
  ]);
  if (!result?.ok || result.data.status === "PENDING_CLAIM") redirect(`/${locale}/guest` as Route);
  const t = await getTranslations({ locale, namespace: "rider.exit" });
  const payment = result.data.paymentStatus;
  const paid =
    payment === "PAID" || payment === "EXEMPT" || result.data.feeSoFar?.amountMinor === 0;

  return (
    <RiderShell locale={locale} title={t("guestTitle")} backHref={`/${locale}/guest`}>
      <ExitQrView
        mode="guest"
        qr={qr?.token ?? null}
        sessionId={null}
        paid={paid}
        name={t("guestName")}
        plate={result.data.plateIdOriginal}
        plateProvince={result.data.plateProvince}
        payHref={`/${locale}/guest/pay`}
        doneHref={`/${locale}/guest`}
        recoverHref={`/${locale}/guest/recover${site ? `?site=${site}` : ""}`}
      />
    </RiderShell>
  );
}
