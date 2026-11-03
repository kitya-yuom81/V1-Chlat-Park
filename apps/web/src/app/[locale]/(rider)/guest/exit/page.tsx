import type { Route } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { ExitPassView } from "@/components/rider/exit-pass-view";
import { RiderShell } from "@/components/rider/shell";
import { loadGuestSession, rememberedSiteCode } from "@/lib/rider/server";

/** A guest's exit pass. */
export default async function GuestExitPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [result, site] = await Promise.all([loadGuestSession(), rememberedSiteCode()]);
  if (!result?.ok || result.data.status === "PENDING_CLAIM") redirect(`/${locale}/guest` as Route);
  const t = await getTranslations({ locale, namespace: "rider.exit" });

  return (
    <RiderShell locale={locale} title={t("guestTitle")} backHref={`/${locale}/guest`}>
      <ExitPassView
        mode="guest"
        sessionId={null}
        name={t("guestName")}
        plate={result.data.plateIdOriginal}
        payHref={`/${locale}/guest/pay`}
        doneHref={`/${locale}/guest`}
        recoverHref={`/${locale}/guest/recover${site ? `?site=${site}` : ""}`}
      />
    </RiderShell>
  );
}
