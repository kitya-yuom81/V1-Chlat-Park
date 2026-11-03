import { setRequestLocale } from "next-intl/server";

import { GuardAccessProblem } from "@/components/guard/access";
import { ScanFlow } from "@/components/guard/scan-flow";
import { guardHref, scanModeFrom } from "@/lib/guard/paths";
import { requireGuard } from "@/lib/guard/server";

/**
 * The QR scanner (Figma "QR Scanner") and everything that follows a scan:
 * entry (a SmartPass, or a guest's QR to check), exit, a registration QR, and
 * a member's new phone. The page only checks who is here and at which site;
 * the flow itself runs in the browser and asks the API through server
 * actions.
 */
export default async function GuardScanPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ site?: string; mode?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { site: siteParam, mode: modeParam } = await searchParams;
  const mode = scanModeFrom(modeParam);
  const path = guardHref(locale, "/scan", { site: siteParam, mode });

  const access = await requireGuard(locale, path, siteParam);
  if (access.kind !== "ok") {
    return <GuardAccessProblem access={access} locale={locale} retryHref={path} />;
  }
  const { site } = access;

  return (
    <ScanFlow
      key={`${site.id}-${mode}`}
      locale={locale}
      initialMode={mode}
      site={{ id: site.id, name: site.name, timeZone: site.timeZone }}
      dashboardHref={guardHref(locale, "", { site: site.id })}
      registrationHref={guardHref(locale, "/registrations/__ID__", { site: site.id })}
    />
  );
}
