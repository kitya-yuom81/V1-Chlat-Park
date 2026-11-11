import type { RegistrationRequest } from "@chlat/contracts";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";

import { GuardAccessProblem } from "@/components/guard/access";
import { LicencePlate } from "@/components/licence-plate";
import { Icon } from "@/components/guard/icon";
import { AppHeader, ButtonLink, GuardNotice, StatusPill } from "@/components/guard/ui";
import { formatDayTime } from "@/lib/guard/format";
import { guardHref } from "@/lib/guard/paths";
import { guardGet, requireGuard } from "@/lib/guard/server";
import { isUuid } from "@/lib/validation/uuid";

import RegistrationReview from "./review";

/**
 * Registration Verification (Figma): one member's request, from
 * `GET /registrations/{id}`, with both photos (through `/api/guard/photo`,
 * never a public address). The guard ticks the three checks and approves, or
 * rejects with a reason the member will see.
 */
export default async function RegistrationVerificationPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; registrationId: string }>;
  searchParams: Promise<{ site?: string }>;
}) {
  const { locale, registrationId } = await params;
  setRequestLocale(locale);
  if (!isUuid(registrationId)) notFound();
  const { site: siteParam } = await searchParams;
  const path = guardHref(locale, `/registrations/${registrationId}`, { site: siteParam });

  const access = await requireGuard(locale, path, siteParam);
  if (access.kind !== "ok") {
    return <GuardAccessProblem access={access} locale={locale} retryHref={path} />;
  }
  const { site, token } = access;
  const t = await getTranslations({ locale, namespace: "guard.review" });
  const tc = await getTranslations({ locale, namespace: "guard.common" });
  const listHref = guardHref(locale, "/registrations", { site: site.id });

  const result = await guardGet<RegistrationRequest>(
    token,
    locale,
    path,
    `/registrations/${registrationId}`,
    { siteId: site.id },
  );

  if (!result.ok) {
    return (
      <div className="screen registration-screen">
        <AppHeader
          eyebrow={tc("eyebrow")}
          title={t("title")}
          backHref={listHref}
          backLabel={tc("back")}
        />
        <main className="registration-body">
          <GuardNotice title={t("loadFailed")} body={result.error.message}>
            <ButtonLink
              href={result.error.kind === "unavailable" ? path : listHref}
              variant="secondary"
            >
              {result.error.kind === "unavailable" ? tc("tryAgain") : tc("back")}
            </ButtonLink>
          </GuardNotice>
        </main>
      </div>
    );
  }

  const request = result.data;
  const { member, motorcycle } = request;
  const photo = (kind: "rider" | "motorcycle") =>
    `/api/guard/photo?registration=${request.id}&kind=${kind}&site=${site.id}`;
  const tone =
    request.status === "APPROVED" ? "success" : request.status === "PENDING" ? "warning" : "danger";

  return (
    <div className="screen registration-screen">
      <AppHeader
        eyebrow={tc("eyebrow")}
        title={t("title")}
        backHref={listHref}
        backLabel={tc("back")}
        trailing={<StatusPill tone={tone}>{t(`status${request.status}`)}</StatusPill>}
      />
      <main className="registration-body">
        <div className="registration-intro">
          <div>
            <span className="eyebrow">{t("eyebrow")}</span>
            <h1>{t("heading")}</h1>
            <p>{t("intro")}</p>
          </div>
          <span className="scan-reference">
            <Icon name="clock" size={18} />
            <span>
              <small>{t("reference")}</small>
              <b>{formatDayTime(request.submittedAt, locale, site.timeZone)}</b>
            </span>
          </span>
        </div>

        <section className="registration-student-card rider-review-card">
          <div className="registration-card-heading">
            <span className="registration-card-icon">
              <Icon name="id" size={22} />
            </span>
            <div>
              <span>{t("riderInfo")}</span>
              <h2>{member.fullName}</h2>
            </div>
            <StatusPill tone="blue">{t(`role${request.role}`)}</StatusPill>
          </div>
          <div className="review-person">
            {member.hasPhoto ? (
              // A plain <img>: the photo is private and uncached, not for next/image.
              <img
                className="review-photo"
                src={photo("rider")}
                alt={t("riderPhoto", { name: member.fullName })}
              />
            ) : (
              <span className="review-photo review-photo-missing">
                <Icon name="id" size={28} />
                {t("noPhoto")}
              </span>
            )}
            <div className="rider-detail-grid">
              <span className="institution-detail">
                <small>{t("institution")}</small>
                <strong>{member.institution}</strong>
              </span>
              {member.studentId && (
                <span>
                  <small>{t("studentId")}</small>
                  <strong>{member.studentId}</strong>
                </span>
              )}
              <span>
                <small>{t("phone")}</small>
                <strong>{member.phone}</strong>
                <em className={member.phoneVerified ? "verified-phone" : "unverified-phone"}>
                  {member.phoneVerified ? t("verified") : t("notVerified")}
                </em>
              </span>
            </div>
          </div>
        </section>

        <section className="registration-motorcycle-card motorcycle-review-card">
          <div className="registration-card-heading">
            <span className="registration-card-icon blue">
              <Icon name="bike" size={22} />
            </span>
            <div>
              <span>{t("motorcycleInfo")}</span>
              <h2>{t("registered")}</h2>
            </div>
          </div>
          <div className="motorcycle-review-content">
            {motorcycle.hasPhoto ? (
              // A plain <img>: the photo is private and uncached, not for next/image.
              <img src={photo("motorcycle")} alt={t("motorcyclePhoto")} />
            ) : (
              <span className="review-photo-missing motorcycle-photo-missing">
                <Icon name="bike" size={30} />
                {t("noPhoto")}
              </span>
            )}
            <div className="motorcycle-primary-details">
              <span className="large-plate-label">{t("plate")}</span>
              <LicencePlate
                number={motorcycle.plateIdOriginal}
                province={motorcycle.plateProvince}
                size="lg"
              />
              <div className="motorcycle-model-row">
                <span>
                  <small>{t("brand")}</small>
                  <strong>{motorcycle.brand}</strong>
                </span>
                <span>
                  <small>{t("model")}</small>
                  <strong>{motorcycle.model}</strong>
                </span>
                <span>
                  <small>{t("colour")}</small>
                  <strong>{motorcycle.colour}</strong>
                </span>
              </div>
            </div>
          </div>
        </section>

        {request.status === "PENDING" ? (
          <RegistrationReview
            registrationId={request.id}
            siteId={site.id}
            listHref={listHref}
            name={member.fullName}
            plate={motorcycle.plateIdOriginal}
            motorcycleLabel={`${motorcycle.brand} ${motorcycle.model}`}
            photosReady={member.hasPhoto && motorcycle.hasPhoto}
          />
        ) : (
          <GuardNotice
            icon="shield"
            tone="neutral"
            title={t("alreadyDecided", { status: t(`status${request.status}`).toLowerCase() })}
          >
            <ButtonLink href={listHref} variant="secondary">
              {t("backToRequests")}
            </ButtonLink>
          </GuardNotice>
        )}
      </main>
    </div>
  );
}
