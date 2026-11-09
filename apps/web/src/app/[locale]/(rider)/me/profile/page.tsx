import { getTranslations, setRequestLocale } from "next-intl/server";

import { RiderIcon } from "@/components/rider/icon";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { Badge, MotorcycleCard } from "@/components/rider/ui";
import { memberSignOutAction } from "@/lib/rider/actions";
import { statusTone } from "@/lib/rider/codes";
import { requireMember } from "@/lib/rider/server";
import { OwnPhoto } from "@/components/rider/own-photo";

/**
 * The member's profile (Figma "Profile"): who they are, their motorcycles
 * and each one's status, the language, and signing out of this phone.
 */
export default async function ProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const path = `/${locale}/me/profile`;
  const access = await requireMember(locale, path);
  if (access.kind !== "ok")
    return <RiderProblem locale={locale} kind={access.kind} retryHref={path} />;
  const { member, registrations } = access.me;
  const t = await getTranslations({ locale, namespace: "rider.profile" });
  const ts = await getTranslations({ locale, namespace: "rider.status" });
  const verified = registrations.some((r) => r.status === "APPROVED");
  const other = locale === "km" ? "en" : "km";

  return (
    <RiderShell locale={locale} title={t("title")} backHref={`/${locale}/me`} nav="profile">
      <div className="content nav-content">
        <div className="profile-card">
          <span className="profile-avatar">
            {member.hasPhoto ? (
              <OwnPhoto
                kind="me"
                alt={member.fullName}
                className="avatar-photo"
                fallback={initialsOf(member.fullName)}
              />
            ) : (
              initialsOf(member.fullName)
            )}
          </span>
          <div>
            <strong>{member.fullName}</strong>
            <small>{member.studentId ?? member.institution}</small>
          </div>
          <Badge tone={verified ? "green" : "amber"}>
            {verified ? t("verified") : t("pending")}
          </Badge>
        </div>
        <div className="details">
          <div className="detail-row">
            <span>{t("phone")}</span>
            <strong>{member.phone}</strong>
          </div>
          <div className="detail-row">
            <span>{t("institution")}</span>
            <strong>{member.institution}</strong>
          </div>
          {member.studentId && (
            <div className="detail-row">
              <span>{t("studentId")}</span>
              <strong>{member.studentId}</strong>
            </div>
          )}
        </div>
        <div className="section-row">
          <strong>{t("motorcycles")}</strong>
        </div>
        {registrations.map((registration) => (
          <div key={registration.id}>
            <MotorcycleCard
              compact
              photoRegistrationId={registration.motorcycle.hasPhoto ? registration.id : null}
              plate={registration.motorcycle.plateIdOriginal}
              model={`${registration.motorcycle.brand} ${registration.motorcycle.model}`}
              colour={registration.motorcycle.colour}
              status={{
                label: ts(registration.status.toLowerCase()),
                tone: statusTone(registration.status),
              }}
            />
            {registration.status === "REJECTED" && registration.rejectionReason && (
              <p className="rejection-line">
                {t("rejectedReason")}: {registration.rejectionReason}
              </p>
            )}
          </div>
        ))}
        <div className="menu-list">
          <a href={`/${other}/me/profile`}>
            <span>
              <RiderIcon name="globe" size={19} />
            </span>
            {t("language")}
            <RiderIcon name="chevron" size={18} />
          </a>
        </div>
        <div className="grow" />
        <form action={memberSignOutAction}>
          <input type="hidden" name="locale" value={locale} />
          <button type="submit" className="button button-outline">
            <RiderIcon name="logout" size={18} />
            <span>{t("signOut")}</span>
          </button>
        </form>
      </div>
    </RiderShell>
  );
}

/** "Sok Dara" → "SD": shown when there is no photo yet. */
function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}
