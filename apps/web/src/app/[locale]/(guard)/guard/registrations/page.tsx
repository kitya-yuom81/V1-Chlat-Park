import type { RegistrationRequest, RegistrationStatus } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { GuardAccessProblem } from "@/components/guard/access";
import { Icon } from "@/components/guard/icon";
import { AppHeader, ButtonLink, GuardNotice, StatusPill } from "@/components/guard/ui";
import { formatDayTime } from "@/lib/guard/format";
import { guardHref } from "@/lib/guard/paths";
import { guardGet, requireGuard } from "@/lib/guard/server";

const STATUSES: RegistrationStatus[] = ["PENDING", "APPROVED", "REJECTED", "REVOKED"];

/**
 * Registration Requests (Figma): the members waiting for a guard, from
 * `GET /registrations`, oldest first. Search by name or plate, filter by
 * status, one page at a time. The API decides which requests a guard sees.
 */
export default async function RegistrationRequestsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ site?: string; status?: string; search?: string; cursor?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const requested = await searchParams;
  const status: RegistrationStatus = (STATUSES as string[]).includes(requested.status ?? "")
    ? (requested.status as RegistrationStatus)
    : "PENDING";
  const search = (requested.search ?? "").trim().slice(0, 60);
  const cursor = requested.cursor?.trim() || undefined;
  const path = guardHref(locale, "/registrations", {
    site: requested.site,
    status: status === "PENDING" ? undefined : status,
    search,
    cursor,
  });

  const access = await requireGuard(locale, path, requested.site);
  if (access.kind !== "ok") {
    return <GuardAccessProblem access={access} locale={locale} retryHref={path} />;
  }
  const { site, token } = access;
  const t = await getTranslations({ locale, namespace: "guard.requests" });
  const tc = await getTranslations({ locale, namespace: "guard.common" });

  const [list, pending] = await Promise.all([
    guardGet<{
      data: RegistrationRequest[];
      page: { nextCursor: string | null; hasMore: boolean };
    }>(token, locale, path, "/registrations", {
      siteId: site.id,
      status,
      search: search || undefined,
      cursor,
      limit: 20,
    }),
    guardGet<{ pendingRegistrations: number }>(token, locale, path, "/gate/today", {
      siteId: site.id,
    }),
  ]);
  const pendingCount = pending.ok ? pending.data.pendingRegistrations : null;
  const filtered = Boolean(search) || status !== "PENDING";
  const base = guardHref(locale, "/registrations", { site: site.id });

  return (
    <div className="screen requests-screen">
      <AppHeader
        eyebrow={tc("eyebrow")}
        title={t("title")}
        backHref={guardHref(locale, "", { site: site.id })}
        backLabel={tc("back")}
        trailing={
          pendingCount !== null && (
            <StatusPill tone="warning">
              {pendingCount} {t("statusPENDING")}
            </StatusPill>
          )
        }
      />
      <main className="requests-body">
        <div className="requests-heading">
          <div>
            <span className="eyebrow">{t("eyebrow")}</span>
            <h1>{t("heading")}</h1>
            <p>{t("intro")}</p>
          </div>
          <div className="requests-heading-side">
            {pendingCount !== null && (
              <div className="pending-summary">
                <span>{pendingCount}</span>
                <div>
                  <small>{t("pendingTotal")}</small>
                  <strong>{t("awaiting")}</strong>
                </div>
              </div>
            )}
            <ButtonLink
              href={guardHref(locale, "/scan", { site: site.id, mode: "registration" })}
              variant="secondary"
            >
              <Icon name="scan" size={19} /> {t("scanQr")}
            </ButtonLink>
          </div>
        </div>

        <form className="request-toolbar" method="GET" action={`/${locale}/guard/registrations`}>
          <input type="hidden" name="site" value={site.id} />
          <label className="request-search">
            <Icon name="search" size={19} />
            <input
              name="search"
              defaultValue={search}
              maxLength={60}
              placeholder={t("search")}
              aria-label={t("search")}
            />
          </label>
          <label className="request-select">
            <span>{t("status")}</span>
            <select name="status" defaultValue={status}>
              {STATUSES.map((value) => (
                <option key={value} value={value}>
                  {t(`status${value}`)}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="button button-primary request-apply">
            {t("apply")}
          </button>
        </form>

        {!list.ok ? (
          <GuardNotice title={t("loadFailed")} body={list.error.message}>
            <ButtonLink href={list.error.kind === "invalid" ? base : path} variant="secondary">
              {tc("tryAgain")}
            </ButtonLink>
          </GuardNotice>
        ) : (
          <section className="requests-table-card">
            <div className="requests-table-scroll">
              <table className="requests-table">
                <thead>
                  <tr>
                    <th>{t("colRider")}</th>
                    <th>{t("colPlate")}</th>
                    <th>{t("colMotorcycle")}</th>
                    <th>{t("colSubmitted")}</th>
                    <th>{t("colStatus")}</th>
                    <th>{t("colAction")}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.data.data.map((request) => (
                    <tr key={request.id}>
                      <td>
                        <strong>{request.member.fullName}</strong>
                        <small>{request.member.institution}</small>
                      </td>
                      <td>
                        <b className="table-plate">{request.motorcycle.plateIdOriginal}</b>
                      </td>
                      <td>
                        <strong>
                          {request.motorcycle.brand} {request.motorcycle.model}
                        </strong>
                        <small>{request.motorcycle.colour}</small>
                      </td>
                      <td>
                        <strong>{formatDayTime(request.submittedAt, locale, site.timeZone)}</strong>
                      </td>
                      <td>
                        <span className={`request-status status-${request.status.toLowerCase()}`}>
                          {t(`status${request.status}`)}
                        </span>
                      </td>
                      <td>
                        <ButtonLink
                          href={guardHref(locale, `/registrations/${request.id}`, {
                            site: site.id,
                          })}
                          variant={request.status === "PENDING" ? "primary" : "secondary"}
                        >
                          {request.status === "PENDING" ? t("review") : t("open")}
                        </ButtonLink>
                      </td>
                    </tr>
                  ))}
                  {list.data.data.length === 0 && (
                    <tr>
                      <td colSpan={6} className="empty-requests">
                        <Icon name="shield" size={25} />
                        <strong>{filtered ? t("emptyFilteredTitle") : t("emptyTitle")}</strong>
                        <span>{filtered ? t("emptyFilteredBody") : t("emptyBody")}</span>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            <div className="table-footer">
              <span>
                <Icon name="lock" size={13} />
                {t("siteOnly", { site: site.name })}
              </span>
              {list.data.page.hasMore && list.data.page.nextCursor && (
                <a
                  className="table-next"
                  href={guardHref(locale, "/registrations", {
                    site: site.id,
                    status: status === "PENDING" ? undefined : status,
                    search,
                    cursor: list.data.page.nextCursor,
                  })}
                >
                  {t("nextPage")} <Icon name="chevron" size={14} />
                </a>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
