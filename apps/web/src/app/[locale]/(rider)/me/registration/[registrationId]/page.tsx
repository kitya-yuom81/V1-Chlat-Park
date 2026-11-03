import type { Route } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";

import { PhotoUpload } from "@/components/rider/photo-upload";
import { RegistrationQrView } from "@/components/rider/registration-qr-view";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { Badge, ButtonLink, NoticeCard, SuccessIcon } from "@/components/rider/ui";
import { requireMember } from "@/lib/rider/server";
import { isUuid } from "@/lib/validation/uuid";

/**
 * A motorcycle waiting for a guard: its registration QR, and the photos the
 * guard needs (the guard cannot approve until both are there).
 */
export default async function RegistrationPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; registrationId: string }>;
  searchParams: Promise<{ new?: string }>;
}) {
  const { locale, registrationId } = await params;
  const justRegistered = (await searchParams).new === "1";
  setRequestLocale(locale);
  if (!isUuid(registrationId)) notFound();
  const path = `/${locale}/me/registration/${registrationId}`;
  const access = await requireMember(locale, path);
  if (access.kind !== "ok")
    return <RiderProblem locale={locale} kind={access.kind} retryHref={path} />;
  const registration = access.me.registrations.find((r) => r.id === registrationId);
  if (!registration) notFound();
  if (registration.status !== "PENDING") redirect(`/${locale}/me` as Route);
  const t = await getTranslations({ locale, namespace: "rider.registration" });
  const tj = await getTranslations({ locale, namespace: "rider.join" });
  const photosMissing =
    !access.me.member.hasPhoto ||
    (registration.role === "PRIMARY" && !registration.motorcycle.hasPhoto);

  return (
    <RiderShell locale={locale} title={t("title")} backHref={`/${locale}/me`}>
      <div className="content qr-screen">
        {justRegistered && (
          <div className="centered submitted-head">
            <SuccessIcon />
            <Badge tone="green">{tj("received")}</Badge>
            <h1 className="page-title">{tj("submittedTitle")}</h1>
            <p>{tj("photosBody")}</p>
          </div>
        )}
        {justRegistered && photosMissing && (
          <>
            {!access.me.member.hasPhoto && (
              <PhotoUpload kind="me" title={tj("yourPhoto")} hint={tj("yourPhotoHint")} />
            )}
            {registration.role === "PRIMARY" && !registration.motorcycle.hasPhoto && (
              <PhotoUpload
                kind="motorcycle"
                registrationId={registration.id}
                title={tj("motorcyclePhoto")}
                hint={tj("motorcyclePhotoHint")}
              />
            )}
          </>
        )}
        <RegistrationQrView
          registrationId={registration.id}
          name={access.me.member.fullName}
          plate={registration.motorcycle.plateIdOriginal}
        />
        {photosMissing && !justRegistered && (
          <>
            <NoticeCard tone="amber">{tj("photosNeeded")}</NoticeCard>
            {!access.me.member.hasPhoto && (
              <PhotoUpload kind="me" title={tj("yourPhoto")} hint={tj("yourPhotoHint")} />
            )}
            {registration.role === "PRIMARY" && !registration.motorcycle.hasPhoto && (
              <PhotoUpload
                kind="motorcycle"
                registrationId={registration.id}
                title={tj("motorcyclePhoto")}
                hint={tj("motorcyclePhotoHint")}
              />
            )}
          </>
        )}
        <ButtonLink href={`/${locale}/me`} variant="secondary" icon="home">
          {t("home")}
        </ButtonLink>
      </div>
    </RiderShell>
  );
}
