import { getTranslations, setRequestLocale } from "next-intl/server";

import { safeNextPath } from "@/lib/auth/cookie-options";

import { LoginForm } from "./login-form";

/**
 * The staff sign-in page (owners and admins): email and password.
 *
 * Guards sign in on the tablet with their Guard ID (Day 16); members never
 * have a password. After signing in the browser goes back to `next`, a path
 * on this site only.
 */
export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { next } = await searchParams;
  const t = await getTranslations({ locale, namespace: "login" });

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <div className="surface p-6">
        <h1 className="text-xl font-bold tracking-tight text-ink-950">{t("title")}</h1>
        <p className="mt-1 text-sm text-ink-600">{t("subtitle")}</p>
        <LoginForm
          locale={locale}
          next={safeNextPath(next, locale)}
          labels={{
            email: t("email"),
            password: t("password"),
            submit: t("submit"),
            submitting: t("submitting"),
            invalid: t("invalid"),
            suspended: t("suspended"),
            rateLimited: t("rateLimited"),
            unavailable: t("unavailable"),
          }}
        />
      </div>
    </main>
  );
}
