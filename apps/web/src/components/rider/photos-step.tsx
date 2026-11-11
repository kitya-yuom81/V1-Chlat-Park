"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { PhotoUpload } from "./photo-upload";
import { Button } from "./ui";

/**
 * The two required photos with a "Continue" button under them. The page
 * does not jump ahead when a photo finishes: the rider sees both photos
 * done, then taps Continue to get the registration QR.
 */
export function PhotosStep({
  registrationId,
  needsMotorcycle,
  meDone,
  motorcycleDone,
}: {
  registrationId: string;
  needsMotorcycle: boolean;
  meDone: boolean;
  motorcycleDone: boolean;
}) {
  const t = useTranslations("rider.join");
  const router = useRouter();
  const [me, setMe] = useState(meDone);
  const [moto, setMoto] = useState(motorcycleDone || !needsMotorcycle);
  const [pending, startTransition] = useTransition();
  const ready = me && moto;

  return (
    <>
      <PhotoUpload
        kind="me"
        title={t("yourPhoto")}
        hint={t("yourPhotoHint")}
        initiallyDone={meDone}
        onDone={() => setMe(true)}
      />
      {needsMotorcycle && (
        <PhotoUpload
          kind="motorcycle"
          registrationId={registrationId}
          title={t("motorcyclePhoto")}
          hint={t("motorcyclePhotoHint")}
          initiallyDone={motorcycleDone}
          onDone={() => setMoto(true)}
        />
      )}
      {!ready && <p className="field-hint photos-wait">{t("photosWait")}</p>}
      <Button
        icon="check"
        disabled={!ready || pending}
        onClick={() => startTransition(() => router.refresh())}
      >
        {t("continue")}
      </Button>
    </>
  );
}
