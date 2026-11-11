import type { SmartPass } from "@chlat/contracts";
import type { Route } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";

import { PhotosStep } from "@/components/rider/photos-step";
import { RegistrationQrView } from "@/components/rider/registration-qr-view";
import { RiderProblem, RiderShell } from "@/components/rider/shell";
import { SmartPassView } from "@/components/rider/smartpass-view";
import { Badge, ButtonLink, NoticeCard, SuccessIcon } from "@/components/rider/ui";
import { memberGet, requireMember } from "@/lib/rider/server";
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
  const passes = await memberGet<{ data: SmartPass[] }>(
    access.token,
    locale,
    path,
    "/members/me/smartpass",
  );
  const pass = passes.ok
    ? (passes.data.data.find((p) => p.registrationId === registration.id) ?? null)
    : null;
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
        {photosMissing ? (
          // Both photos are required before the registration QR appears: the
          // guard compares them with the rider and the motorcycle.
          <>
            <NoticeCard tone="amber">{tj("photosRequired")}</NoticeCard>
            <PhotosStep
              registrationId={registration.id}
              needsMotorcycle={registration.role === "PRIMARY"}
              meDone={access.me.member.hasPhoto}
              motorcycleDone={registration.motorcycle.hasPhoto}
            />
          </>
        ) : pass ? (
          // One QR from the first day (ADR-014 update): the SmartPass. Its
          // first scan at the gate takes the guard to this motorcycle's check.
          <SmartPassView passes={[pass]} name={access.me.member.fullName} />
        ) : (
          <RegistrationQrView
            registrationId={registration.id}
            name={access.me.member.fullName}
            plate={registration.motorcycle.plateIdOriginal}
          />
        )}
        <ButtonLink href={`/${locale}/me`} variant="secondary" icon="home">
          {t("home")}
        </ButtonLink>
      </div>
    </RiderShell>
  );
}
