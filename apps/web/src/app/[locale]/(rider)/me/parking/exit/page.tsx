import type { Route } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { ExitPassView } from "@/components/rider/exit-pass-view";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { requireMember } from "@/lib/rider/server";

/** The member's exit pass for the active parking. */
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

  return (
    <RiderShell locale={locale} title={t("title")} backHref={`/${locale}/me/parking`}>
      <ExitPassView
        mode="member"
        sessionId={session.id}
        name={access.me.member.fullName}
        plate={session.plateIdOriginal}
        payHref={`/${locale}/me/parking/pay`}
        doneHref={`/${locale}/me/history`}
      />
    </RiderShell>
  );
}
