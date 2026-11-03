import type { ParkingSession } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { Badge } from "@/components/rider/ui";
import { formatMoney, formatTime } from "@/lib/guard/format";
import { sessionStatusKey } from "@/lib/rider/codes";
import { memberGet, requireMember } from "@/lib/rider/server";

const TIME_ZONE = "Asia/Phnom_Penh";

/** Parking history (Figma "Parking history"), newest first, one page at a time. */
export default async function HistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ cursor?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { cursor } = await searchParams;
  const path = `/${locale}/me/history${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`;
  const access = await requireMember(locale, path);
  if (access.kind !== "ok")
    return <RiderProblem locale={locale} kind={access.kind} retryHref={path} />;
  const t = await getTranslations({ locale, namespace: "rider.history" });
  const ts = await getTranslations({ locale, namespace: "rider.status" });
  const list = await memberGet<{
    data: ParkingSession[];
    page: { nextCursor: string | null; hasMore: boolean };
  }>(access.token, locale, path, "/members/me/sessions", { limit: 20, cursor });
  const completed = list.ok ? list.data.data.filter((s) => s.status === "COMPLETED") : [];
  const paidTotal = completed.reduce((sum, s) => sum + (s.feeAmountMinor ?? 0), 0);
  const currency = completed.find((s) => s.feeCurrency)?.feeCurrency ?? "KHR";

  return (
    <RiderShell locale={locale} title={t("title")} backHref={`/${locale}/me`} nav="history">
      <div className="content nav-content">
        {list.ok && (
          <div className="history-summary">
            <span>
              <small>{t("sessions")}</small>
              <strong>{list.data.data.length}</strong>
            </span>
            <span>
              <small>{t("paid")}</small>
              <strong>{formatMoney(paidTotal, currency, locale)}</strong>
            </span>
          </div>
        )}
        {!list.ok && <p className="empty-line">{t("loadFailed")}</p>}
        {list.ok && list.data.data.length === 0 && <p className="empty-line">{t("empty")}</p>}
        {list.ok &&
          list.data.data.map((session) => {
            const at = session.entryAt ?? session.createdAt;
            const day = new Date(at).toLocaleDateString(locale === "km" ? "km-KH" : "en-GB", {
              timeZone: TIME_ZONE,
              day: "2-digit",
            });
            const month = new Date(at).toLocaleDateString(locale === "km" ? "km-KH" : "en-GB", {
              timeZone: TIME_ZONE,
              month: "short",
            });
            const minutes =
              session.entryAt && session.exitAt
                ? Math.round(
                    (Date.parse(String(session.exitAt)) - Date.parse(String(session.entryAt))) /
                      60000,
                  )
                : null;
            return (
              <div className="history-item" key={session.id}>
                <span className="date-box">
                  <strong>{day}</strong>
                  <small>{month}</small>
                </span>
                <span>
                  <strong>{session.plateIdOriginal}</strong>
                  <small>
                    {formatTime(at, locale, TIME_ZONE)}
                    {minutes !== null &&
                      ` · ${t("duration", { hours: Math.floor(minutes / 60), minutes: minutes % 60 })}`}
                  </small>
                </span>
                <span className="history-fee">
                  <strong>
                    {session.feeAmountMinor !== null && session.feeCurrency
                      ? formatMoney(session.feeAmountMinor, session.feeCurrency, locale)
                      : "—"}
                  </strong>
                  <Badge tone={session.status === "COMPLETED" ? "green" : "blue"}>
                    {ts(sessionStatusKey(session.status))}
                  </Badge>
                </span>
              </div>
            );
          })}
        {list.ok && list.data.page.hasMore && list.data.page.nextCursor && (
          <a
            className="button button-outline"
            href={`/${locale}/me/history?cursor=${encodeURIComponent(list.data.page.nextCursor)}`}
          >
            <span>{t("more")}</span>
          </a>
        )}
      </div>
    </RiderShell>
  );
}
