import type { GateList, GateListView } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { GuardAccessProblem } from "@/components/guard/access";
import { Icon } from "@/components/guard/icon";
import { AppHeader, ButtonLink, GuardNotice, StatusPill } from "@/components/guard/ui";
import { formatDayTime } from "@/lib/guard/format";
import { guardHref } from "@/lib/guard/paths";
import { guardGet, requireGuard } from "@/lib/guard/server";

/**
 * The lists behind the dashboard numbers (`GET /gate/list`), plates only:
 *
 * - **Parked now** — every motorcycle inside, oldest first, member or guest,
 *   entry time, paid or not. Useful at closing time.
 * - **Guests waiting** — guests who made an entry QR and were not checked in
 *   yet; a QR that ran out is shown greyed (the guest gave up or needs a new one).
 */
export default async function GuardListsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ site?: string; view?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const requested = await searchParams;
  const view: GateListView = requested.view === "waiting" ? "waiting" : "inside";
  const path = guardHref(locale, "/parked", {
    site: requested.site,
    view: view === "inside" ? undefined : view,
  });

  const access = await requireGuard(locale, path, requested.site);
  if (access.kind !== "ok") {
    return <GuardAccessProblem access={access} locale={locale} retryHref={path} />;
  }
  const { site, token } = access;
  const t = await getTranslations({ locale, namespace: "guard.lists" });
  const tc = await getTranslations({ locale, namespace: "guard.common" });

  const list = await guardGet<GateList>(token, locale, path, "/gate/list", {
    siteId: site.id,
    view,
  });
  const tab = (target: GateListView) =>
    guardHref(locale, "/parked", { site: site.id, view: target === "inside" ? undefined : target });
  const rows = list.ok ? list.data.data : [];
  const unpaid = rows.filter((row) => !row.paid).length;
  const live = rows.filter((row) => row.qrLive).length;

  return (
    <div className="screen requests-screen">
      <AppHeader
        eyebrow={tc("eyebrow")}
        title={view === "inside" ? t("insideTitle") : t("waitingTitle")}
        backHref={guardHref(locale, "", { site: site.id })}
        backLabel={tc("back")}
      />
      <main className="requests-body">
        <nav className="list-tabs" aria-label={t("tabs")}>
          <a href={tab("inside")} aria-current={view === "inside" ? "page" : undefined}>
            <Icon name="bike" size={18} /> {t("insideTab")}
          </a>
          <a href={tab("waiting")} aria-current={view === "waiting" ? "page" : undefined}>
            <Icon name="users" size={18} /> {t("waitingTab")}
          </a>
        </nav>

        <div className="requests-heading">
          <div>
            <span className="eyebrow">{site.name}</span>
            <h1>{view === "inside" ? t("insideHeading") : t("waitingHeading")}</h1>
            <p>{view === "inside" ? t("insideIntro") : t("waitingIntro")}</p>
          </div>
          {list.ok && (
            <div className="pending-summary">
              <span>{view === "inside" ? rows.length : live}</span>
              <div>
                <small>{view === "inside" ? t("insideCount") : t("waitingCount")}</small>
                <strong>
                  {view === "inside" ? t("unpaidCount", { count: unpaid }) : t("liveNote")}
                </strong>
              </div>
            </div>
          )}
        </div>

        {!list.ok ? (
          <GuardNotice title={t("loadFailed")} body={list.error.message}>
            <ButtonLink href={path} variant="secondary">
              {tc("tryAgain")}
            </ButtonLink>
          </GuardNotice>
        ) : (
          <section className="requests-table-card">
            <div className="requests-table-scroll">
              <table className="requests-table">
                <thead>
                  <tr>
                    <th>{t("colPlate")}</th>
                    <th>{t("colKind")}</th>
                    <th>{view === "inside" ? t("colEntry") : t("colQrMade")}</th>
                    <th>{view === "inside" ? t("colPayment") : t("colQr")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr
                      key={row.sessionId}
                      className={view === "waiting" && !row.qrLive ? "row-faded" : undefined}
                    >
                      <td>
                        <b className="table-plate">{row.plateIdOriginal}</b>
                      </td>
                      <td>
                        <StatusPill tone={row.kind === "MEMBER" ? "blue" : "neutral"}>
                          {t(`kind${row.kind}`)}
                        </StatusPill>
                      </td>
                      <td>
                        <strong>{formatDayTime(row.at, locale, site.timeZone)}</strong>
                      </td>
                      <td>
                        {view === "inside" ? (
                          <StatusPill tone={row.paid ? "success" : "warning"}>
                            {row.paid ? t("paid") : t("unpaid")}
                          </StatusPill>
                        ) : (
                          <StatusPill tone={row.qrLive ? "success" : "muted"}>
                            {row.qrLive ? t("qrLive") : t("qrExpired")}
                          </StatusPill>
                        )}
                      </td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={4} className="empty-requests">
                        <Icon name="shield" size={25} />
                        <strong>{view === "inside" ? t("insideEmpty") : t("waitingEmpty")}</strong>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                <Icon name="lock" size={13} />
                {t("plateOnly")}
              </span>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
