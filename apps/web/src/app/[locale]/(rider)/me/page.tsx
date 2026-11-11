import type { ParkingSession } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";

import { RiderIcon } from "@/components/rider/icon";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { Badge, MotorcycleCard, NoticeCard } from "@/components/rider/ui";
import { formatMoney, formatTime, partOfDay } from "@/lib/guard/format";
import { sessionStatusKey, statusTone } from "@/lib/rider/codes";
import { memberGet, requireMember } from "@/lib/rider/server";
import { LangToggle } from "@/components/lang-toggle";
import { OwnPhoto } from "@/components/rider/own-photo";

const TIME_ZONE = "Asia/Phnom_Penh";

/**
 * A member's home (Figma "Home"): what to do next, in one card — go to the
 * parking if parked, open the SmartPass if approved, or show the
 * registration QR while a guard has not checked the motorcycle yet — then the
 * motorcycles, quick actions and the latest parking.
 */
export default async function MemberHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const path = `/${locale}/me`;
  const access = await requireMember(locale, path);
  if (access.kind !== "ok")
    return <RiderProblem locale={locale} kind={access.kind} retryHref={path} />;
  const { me, token } = access;
  const t = await getTranslations({ locale, namespace: "rider.home" });
  const ts = await getTranslations({ locale, namespace: "rider.status" });

  const recent = await memberGet<{ data: ParkingSession[] }>(
    token,
    locale,
    path,
    "/members/me/sessions",
    { limit: 3 },
  );
  const approved = me.registrations.find((r) => r.status === "APPROVED");
  const pending = me.registrations.find((r) => r.status === "PENDING");
  const rejected = me.registrations.find((r) => r.status === "REJECTED");
  const firstName = me.member.fullName.split(" ")[0] ?? me.member.fullName;

  const hero = me.activeSession
    ? {
        label: t("parkedLabel"),
        title: t("parkedTitle"),
        body: t("parkedBody", { plate: me.activeSession.plateIdOriginal }),
        href: `/${locale}/me/parking`,
        cta: t("parkedCta"),
        icon: "parking" as const,
        ready: true,
      }
    : approved
      ? {
          label: t("readyLabel"),
          title: t("readyTitle"),
          body: t("readyBody"),
          href: `/${locale}/me/pass`,
          cta: t("readyCta"),
          icon: "scan" as const,
          ready: true,
        }
      : pending
        ? {
            label: t("pendingLabel"),
            title: t("pendingTitle"),
            body: t("pendingBody"),
            href: `/${locale}/me/registration/${pending.id}`,
            cta:
              !me.member.hasPhoto || (pending.role === "PRIMARY" && !pending.motorcycle.hasPhoto)
                ? t("pendingPhotosCta")
                : t("pendingCta"),
            icon: "qr" as const,
            ready: false,
          }
        : {
            label: t("rejectedLabel"),
            title: t("rejectedTitle"),
            body: rejected?.rejectionReason ?? t("rejectedBody"),
            href: `/${locale}/me/profile`,
            cta: t("rejectedCta"),
            icon: "bike" as const,
            ready: false,
          };

  return (
    <RiderShell locale={locale} nav="home" langToggle={false}>
      <div className="dashboard">
        <div className="dashboard-header">
          <div>
            <span className="muted">{t(partOfDay(new Date(), TIME_ZONE))}</span>
            <h1 className="dashboard-title">{t("hello", { name: firstName })}</h1>
          </div>
          <div className="dashboard-actions">
            <LangToggle />
            <a className="avatar-button" href={`/${locale}/me/profile`} aria-label={t("profile")}>
              {me.member.hasPhoto ? (
                <OwnPhoto
                  kind="me"
                  alt={me.member.fullName}
                  className="avatar-photo"
                  fallback={initials(me.member.fullName)}
                />
              ) : (
                initials(me.member.fullName)
              )}
            </a>
          </div>
        </div>

        <div className="status-hero">
          <div className="row-between">
            {hero.ready ? (
              <span className="status-label">
                <span className="status-dot" /> {hero.label}
              </span>
            ) : (
              <Badge tone="amber">{hero.label}</Badge>
            )}
            <RiderIcon name="shield" size={22} />
          </div>
          <div className="status-title">{hero.title}</div>
          <p>{hero.body}</p>
          <a href={hero.href}>
            <RiderIcon name={hero.icon} size={20} />
            {hero.cta}
            <RiderIcon name="chevron" size={18} />
          </a>
          <span className="hero-shape" />
        </div>

        {me.registrations.map((registration) => (
          <a
            key={registration.id}
            className="motor-link"
            href={
              registration.status === "PENDING"
                ? `/${locale}/me/registration/${registration.id}`
                : `/${locale}/me/profile`
            }
          >
            <MotorcycleCard
              compact
              photoRegistrationId={registration.motorcycle.hasPhoto ? registration.id : null}
              plate={registration.motorcycle.plateIdOriginal}
              plateProvince={registration.motorcycle.plateProvince}
              model={`${registration.motorcycle.brand} ${registration.motorcycle.model}`}
              colour={registration.motorcycle.colour}
              status={{
                label: ts(registration.status.toLowerCase()),
                tone: statusTone(registration.status),
              }}
            />
          </a>
        ))}

        {pending && !me.activeSession && (
          <div className="pending-dashboard-notice">
            <NoticeCard tone="amber">{t("pendingNotice")}</NoticeCard>
          </div>
        )}

        <div className="quick-title">{t("quickActions")}</div>
        <div className="quick-grid">
          <a href={`/${locale}/me/pass`}>
            <span>
              <RiderIcon name="scan" />
            </span>
            <strong>{approved ? t("quickPass") : t("quickLocked")}</strong>
            <small>{approved ? t("quickPassNote") : t("quickLockedNote")}</small>
          </a>
          <a href={`/${locale}/me/history`}>
            <span>
              <RiderIcon name="history" />
            </span>
            <strong>{t("quickHistory")}</strong>
            <small>{t("quickHistoryNote")}</small>
          </a>
          <a href={`/${locale}/me/parking`}>
            <span>
              <RiderIcon name="wallet" />
            </span>
            <strong>{t("quickPay")}</strong>
            <small>{me.activeSession ? t("quickPayNote") : t("quickPayNone")}</small>
          </a>
        </div>

        <div className="section-row">
          <strong>{t("recent")}</strong>
          <a href={`/${locale}/me/history`}>{t("viewAll")}</a>
        </div>
        {recent.ok && recent.data.data.length === 0 && (
          <p className="empty-line">{t("noParking")}</p>
        )}
        {recent.ok &&
          recent.data.data.map((session) => (
            <div className="recent-card" key={session.id}>
              <span className="recent-icon">
                <RiderIcon name="parking" />
              </span>
              <span>
                <strong>{session.plateIdOriginal}</strong>
                <small>
                  {session.entryAt ? formatTime(session.entryAt, locale, TIME_ZONE) : "—"}
                </small>
              </span>
              <span className="recent-fee">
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
          ))}
      </div>
    </RiderShell>
  );
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
