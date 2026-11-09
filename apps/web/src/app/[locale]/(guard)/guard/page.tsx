import type { GateToday } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { GuardAccessProblem } from "@/components/guard/access";
import { Icon, type IconName } from "@/components/guard/icon";
import { LocationSwitch } from "@/components/guard/location-switch";
import { Brand, ButtonLink, GuardNotice } from "@/components/guard/ui";
import { signOutAction } from "@/lib/auth/actions";
import { formatTime, partOfDay } from "@/lib/guard/format";
import { guardHref } from "@/lib/guard/paths";
import { guardGet, requireGuard } from "@/lib/guard/server";
import { LangToggle } from "@/components/lang-toggle";

const METHOD_KEY = {
  SMARTPASS: "methodSmartpass",
  GUEST_QR: "methodGuestQr",
  GUARD_MANUAL: "methodManual",
} as const;

/**
 * The guard dashboard (Figma "Dashboard"): today at the guard's site from
 * `GET /gate/today`, the location switch, the four things a guard does, and
 * the latest entries and exits.
 *
 * Guests have no buttons of their own: their QR goes through the same Entry
 * and Exit scans, and the API tells the tablet it is a guest.
 */
export default async function GuardDashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ site?: string; switched?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { site: siteParam, switched } = await searchParams;
  const path = guardHref(locale, "", { site: siteParam });

  const access = await requireGuard(locale, path, siteParam);
  if (access.kind !== "ok") {
    return <GuardAccessProblem access={access} locale={locale} retryHref={path} />;
  }
  const { site, sites, actor, token } = access;
  const t = await getTranslations({ locale, namespace: "guard.dashboard" });
  const tc = await getTranslations({ locale, namespace: "guard.common" });

  const today = await guardGet<GateToday>(token, locale, path, "/gate/today", {
    siteId: site.id,
  });
  const name = actor.displayName ?? "";
  const greeting = t(partOfDay(new Date(), site.timeZone), { name });
  const at = (page: string, extra: Record<string, string> = {}) =>
    guardHref(locale, page, { site: site.id, ...extra });

  const actions: {
    href: string;
    icon: IconName;
    title: string;
    note: string;
    className: string;
  }[] = [
    {
      href: at("/registrations"),
      icon: "shield",
      title: t("registrationsTitle"),
      note: today.ok
        ? t("registrationsNote", { count: today.data.pendingRegistrations })
        : t("registrationsTitle"),
      className: "action-registration",
    },
    {
      href: at("/scan", { mode: "entry" }),
      icon: "entry",
      title: t("entryTitle"),
      note: t("entryNote"),
      className: "action-entry",
    },
    {
      href: at("/scan", { mode: "exit" }),
      icon: "exit",
      title: t("exitTitle"),
      note: t("exitNote"),
      className: "action-exit",
    },
    {
      href: at("/scan", { mode: "device" }),
      icon: "phone",
      title: t("deviceTitle"),
      note: t("deviceNote"),
      className: "action-device",
    },
  ];

  return (
    <div className="screen dashboard">
      <div className="dash-top">
        <div className="dash-brand-row">
          <Brand light />
          <div className="dash-tools">
            <LangToggle className="lang-toggle lang-toggle-dark" />
            <form action={signOutAction}>
              <input type="hidden" name="locale" value={locale} />
              <input type="hidden" name="to" value="guard" />
              <button type="submit" aria-label={tc("signOut")} title={tc("signOut")}>
                <Icon name="logout" size={21} />
              </button>
            </form>
          </div>
        </div>
        <div className="location-row">
          <div className="guard-location">
            <p>{greeting}</p>
            <span className="location-label">{t("currentLocation")}</span>
            <LocationSwitch
              sites={sites.map((item) => ({ id: item.id, name: item.name }))}
              currentId={site.id}
              baseHref={`/${locale}/guard`}
              labels={{
                assigned: t("assignedLocations"),
                campus: t("campus"),
                onlyAssigned: t("onlyAssigned"),
              }}
            />
          </div>
          {today.ok && (
            <span className="online">
              <i />
              {tc("online")}
            </span>
          )}
        </div>
      </div>

      {switched === "1" && (
        <div className="location-toast" role="status">
          <span>
            <Icon name="check" size={16} />
          </span>
          {t("switched", { name: site.name })}
        </div>
      )}

      <main className="dash-content">
        {today.ok ? (
          <section className="stats-grid" aria-label={t("currentLocation")}>
            <article>
              <span className="stat-icon blue">
                <Icon name="entry" />
              </span>
              <div>
                <small>{t("entries")}</small>
                <strong>{today.data.entries}</strong>
              </div>
            </article>
            <article>
              <span className="stat-icon orange">
                <Icon name="exit" />
              </span>
              <div>
                <small>{t("exits")}</small>
                <strong>{today.data.exits}</strong>
              </div>
            </article>
            <article className="stat-card-link">
              <a href={at("/parked")} aria-label={t("parkedOpen")}>
                <span className="stat-icon green">
                  <Icon name="bike" />
                </span>
                <div>
                  <small>{t("parked")}</small>
                  <strong>{today.data.parked}</strong>
                </div>
                <span className="stat-arrow" aria-hidden="true">
                  <Icon name="chevron" size={18} />
                </span>
              </a>
            </article>
          </section>
        ) : (
          <GuardNotice
            title={t("loadFailed")}
            body={today.error.kind === "unavailable" ? undefined : today.error.message}
          >
            <ButtonLink href={path} variant="secondary">
              {tc("tryAgain")}
            </ButtonLink>
          </GuardNotice>
        )}

        <div className="section-title">
          <div>
            <span className="eyebrow">{t("quickActions")}</span>
            <h2>{t("whatToDo")}</h2>
          </div>
        </div>
        <section className="action-grid action-grid-4">
          {actions.map((action) => (
            <a key={action.href} className={`action-card ${action.className}`} href={action.href}>
              <span className="action-icon">
                <Icon name={action.icon} size={30} />
              </span>
              <span className="action-text">
                <strong>{action.title}</strong>
                <small>{action.note}</small>
              </span>
              <span className="action-arrow">
                <Icon name="chevron" size={20} />
              </span>
            </a>
          ))}
        </section>

        <section className="guest-strip">
          <div className="guest-copy">
            <span className="guest-icon">
              <Icon name="users" />
            </span>
            <div>
              <strong>{t("guestsTitle")}</strong>
              <small>{t("guestsBody")}</small>
            </div>
          </div>
          {today.ok && (
            <a
              className={`guest-waiting ${today.data.waitingGuests > 0 ? "active" : ""}`}
              href={at("/parked", { view: "waiting" })}
            >
              {t("waitingGuests", { count: today.data.waitingGuests })}
              <Icon name="chevron" size={16} />
            </a>
          )}
        </section>

        <section className="activities">
          <div className="section-title compact">
            <div>
              <span className="eyebrow">{t("liveLog")}</span>
              <h2>{t("recent")}</h2>
            </div>
          </div>
          <div className="activity-list">
            {today.ok && today.data.recent.length === 0 && (
              <p className="activity-empty">{t("noActivity")}</p>
            )}
            {today.ok &&
              today.data.recent.map((item) => {
                const who = item.riderName ?? t("guest");
                return (
                  <div className="activity" key={`${item.kind}-${item.at}-${item.plateIdOriginal}`}>
                    <span className={`activity-icon ${item.kind === "ENTRY" ? "blue" : "orange"}`}>
                      <Icon name={item.kind === "ENTRY" ? "entry" : "exit"} size={19} />
                    </span>
                    <div>
                      <strong>
                        {item.kind === "ENTRY"
                          ? t("checkedIn", { name: who })
                          : t("checkedOut", { name: who })}
                      </strong>
                      <small>
                        {item.plateIdOriginal} · {t(METHOD_KEY[item.entryMethod])}
                      </small>
                    </div>
                    <time dateTime={new Date(item.at).toISOString()}>
                      {formatTime(item.at, locale, site.timeZone)}
                    </time>
                  </div>
                );
              })}
          </div>
        </section>
      </main>
    </div>
  );
}
