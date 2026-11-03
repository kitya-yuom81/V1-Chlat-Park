import type { Route } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { JoinWizard } from "@/components/rider/join-wizard";
import { RiderShell } from "@/components/rider/shell";
import { memberSignedIn } from "@/lib/rider/server";

/**
 * Registering as a member. A member already signed in on this phone goes
 * straight to their parking instead.
 */
export default async function JoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ site?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  if (await memberSignedIn()) redirect(`/${locale}/me` as Route);
  const { site } = await searchParams;
  const t = await getTranslations({ locale, namespace: "rider.join" });
  const siteCode = site && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(site) ? site : null;

  return (
    <RiderShell
      locale={locale}
      title={t("title")}
      backHref={siteCode ? `/${locale}/p/${siteCode}` : undefined}
    >
      <JoinWizard
        locale={locale}
        siteCode={siteCode}
        defaultInstitution="American University of Phnom Penh"
      />
    </RiderShell>
  );
}
