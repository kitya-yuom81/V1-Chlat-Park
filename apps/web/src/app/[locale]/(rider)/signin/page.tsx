import type { Route } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";

import { RiderShell } from "@/components/rider/shell";
import { SignInFlow } from "@/components/rider/signin-flow";
import { safeNextPath } from "@/lib/auth/cookie-options";
import { memberSignedIn } from "@/lib/rider/server";

/** A member signing in on a new phone (or after signing out). */
export default async function SignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { next } = await searchParams;
  const target = safeNextPath(next ?? `/${locale}/me`, locale);
  const home = target.startsWith(`/${locale}/me`) ? target : `/${locale}/me`;
  if (await memberSignedIn()) redirect(home as Route);
  const t = await getTranslations({ locale, namespace: "rider.signin" });

  return (
    <RiderShell locale={locale} title={t("topTitle")}>
      <SignInFlow locale={locale} next={home} />
    </RiderShell>
  );
}
