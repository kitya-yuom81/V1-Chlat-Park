import type { SmartPass } from "@chlat/contracts";
import type { Route } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { ExitQrView } from "@/components/rider/exit-qr-view";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { memberGet, requireMember } from "@/lib/rider/server";

/**
 * The member's QR for the exit: the same SmartPass they showed at the entry
 * (ADR-014, one QR). The guard scans it and lets them out once the fee is paid.
 */
export default async function MemberExitPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const path = `/${locale}/me/parking/exit`;
  const access = await requireMember(locale, path);
  if (access.kind !== "ok")
    return <RiderProblem locale={locale} kind={access.kind} retryHref={path} />;
  const session = access.me.activeSession;
  if (!session) redirect(`/${locale}/me/history` as Route);
  const t = await getTranslations({ locale, namespace: "rider.exit" });

  const passes = await memberGet<{ data: SmartPass[] }>(
    access.token,
    locale,
    path,
    "/members/me/smartpass",
  );
  if (!passes.ok) return <RiderProblem locale={locale} kind="unavailable" retryHref={path} />;
  const pass = passes.data.data.find(
    (p) =>
      p.approved &&
      p.motorcycle.plateIdOriginal === session.plateIdOriginal &&
      p.motorcycle.plateProvince === session.plateProvince,
  );

  return (
    <RiderShell locale={locale} title={t("title")} backHref={`/${locale}/me/parking`}>
      <ExitQrView
        mode="member"
        qr={pass?.qrPayload ?? null}
        sessionId={session.id}
        paid={null}
        name={access.me.member.fullName}
        plate={session.plateIdOriginal}
        plateProvince={session.plateProvince}
        payHref={`/${locale}/me/parking/pay`}
        doneHref={`/${locale}/me/history`}
      />
    </RiderShell>
  );
}
