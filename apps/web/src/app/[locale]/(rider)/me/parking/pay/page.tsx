import type { Route } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { PayFlow } from "@/components/rider/pay-flow";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { requireMember } from "@/lib/rider/server";

/** Paying the member's active parking with KHQR. */
export default async function MemberPayPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const path = `/${locale}/me/parking/pay`;
  const access = await requireMember(locale, path);
  if (access.kind !== "ok")
    return <RiderProblem locale={locale} kind={access.kind} retryHref={path} />;
  const session = access.me.activeSession;
  if (!session) redirect(`/${locale}/me/parking` as Route);
  const t = await getTranslations({ locale, namespace: "rider.pay" });

  return (
    <RiderShell locale={locale} title={t("title")} backHref={`/${locale}/me/parking`}>
      <PayFlow
        mode="member"
        sessionId={session.id}
        locale={locale}
        plate={session.plateIdOriginal}
        siteName={null}
        exitHref={`/${locale}/me/parking/exit`}
        backHref={`/${locale}/me/parking`}
      />
    </RiderShell>
  );
}
