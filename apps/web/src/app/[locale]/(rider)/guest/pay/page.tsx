import type { Route } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { PayFlow } from "@/components/rider/pay-flow";
import { RiderShell } from "@/components/rider/shell";
import { loadGuestSession } from "@/lib/rider/server";

/** A guest pays the fee with KHQR. */
export default async function GuestPayPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const result = await loadGuestSession();
  if (!result?.ok || result.data.status !== "ACTIVE") redirect(`/${locale}/guest` as Route);
  const t = await getTranslations({ locale, namespace: "rider.pay" });

  return (
    <RiderShell locale={locale} title={t("title")} backHref={`/${locale}/guest`}>
      <PayFlow
        mode="guest"
        sessionId={null}
        locale={locale}
        plate={result.data.plateIdOriginal}
        siteName={result.data.siteName}
        exitHref={`/${locale}/guest/exit`}
        backHref={`/${locale}/guest`}
      />
    </RiderShell>
  );
}
