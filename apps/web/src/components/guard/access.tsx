import { getTranslations } from "next-intl/server";

import { signOutAction } from "@/lib/auth/actions";
import type { GuardAccess } from "@/lib/guard/server";

import { Icon } from "./icon";
import { Brand, ButtonLink } from "./ui";
import { LangToggle } from "../lang-toggle";

/**
 * The whole page when a guard page cannot open: not a guard account, no site
 * assigned, or the API did not answer. Each says what to do next.
 */
export async function GuardAccessProblem({
  access,
  locale,
  retryHref,
}: {
  access: Exclude<GuardAccess, { kind: "ok" }>;
  locale: string;
  retryHref: string;
}) {
  const t = await getTranslations({ locale, namespace: "guard.access" });
  const tc = await getTranslations({ locale, namespace: "guard.common" });
  const title =
    access.kind === "notGuard"
      ? t("notGuardTitle")
      : access.kind === "noSites"
        ? t("noSitesTitle")
        : t("unavailableTitle");
  const body =
    access.kind === "notGuard"
      ? t("notGuardBody")
      : access.kind === "noSites"
        ? t("noSitesBody")
        : t("unavailableBody");

  return (
    <div className="screen guard-problem-screen">
      <header className="app-header">
        <div className="header-leading">
          <Brand />
        </div>
        <div className="header-tools">
          <LangToggle />
        </div>
      </header>
      <main className="guard-problem" role="alert">
        <span className="guard-problem-icon">
          <Icon name={access.kind === "unavailable" ? "wifi" : "lock"} size={34} />
        </span>
        <h1>{title}</h1>
        <p>{body}</p>
        <div className="guard-problem-actions">
          {access.kind === "unavailable" ? (
            <ButtonLink href={retryHref}>
              <Icon name="scan" size={19} /> {tc("tryAgain")}
            </ButtonLink>
          ) : (
            <form action={signOutAction}>
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="to" value="guard" />
              <button type="submit" className="button button-primary">
                <Icon name="logout" size={19} /> {tc("signOut")}
              </button>
            </form>
          )}
        </div>
      </main>
    </div>
  );
}
