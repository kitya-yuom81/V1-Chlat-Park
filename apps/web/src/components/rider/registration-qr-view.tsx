"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { renewRegistrationQrAction } from "@/lib/rider/actions";
import { onPhoneClock, riderErrorKey, SIGNED_OUT } from "@/lib/rider/codes";

import { QrCode } from "./qr-code";
import { Badge, Button, InfoCard, Logo, NoticeCard } from "./ui";

/**
 * The registration QR (Figma "Registration QR"): the one-time code the guard
 * scans to check a new member and motorcycle. The API keeps only its hash,
 * so it cannot be shown again: this page asks for a fresh one each time it
 * opens (the previous one stops working) and offers "New QR" when it ends.
 */
export function RegistrationQrView({
  registrationId,
  name,
  plate,
}: {
  registrationId: string;
  name: string;
  plate: string;
}) {
  const t = useTranslations("rider.registration");
  const te = useTranslations("rider.errors");
  const [qr, setQr] = useState<{ token: string; expiresAt: string } | null>(null);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());

  const renew = useCallback(async () => {
    setError("");
    const result = await renewRegistrationQrAction(registrationId);
    if (!result.ok) {
      if (result.code === SIGNED_OUT) {
        window.location.assign(
          `/api/session/refresh?next=${encodeURIComponent(window.location.pathname)}`,
        );
        return;
      }
      if (result.code === "REGISTRATION_ALREADY_REVIEWED") {
        window.location.assign(window.location.pathname.replace(/\/registration\/.*$/, ""));
        return;
      }
      setError(te(riderErrorKey(result.code)));
      return;
    }
    setQr({
      token: result.data.registrationQr.token,
      expiresAt: onPhoneClock(String(result.data.registrationQr.expiresAt), result.serverTime),
    });
  }, [registrationId, te]);

  useEffect(() => {
    void renew();
    const tick = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(tick);
  }, [renew]);

  const expired = qr ? Date.parse(qr.expiresAt) <= now : false;

  return (
    <>
      <div className="status-heading">
        <Badge tone={expired ? "red" : "amber"}>{expired ? t("expired") : t("pending")}</Badge>
        <p>{expired ? t("expiredBody") : t("singleUse")}</p>
      </div>
      <div className="qr-card registration-qr-card">
        <Logo />
        {qr ? (
          <QrCode value={qr.token} faded={expired} label={t("qrLabel")} />
        ) : (
          <div className="qr-code qr-loading" aria-busy="true" />
        )}
        <div className="qr-id">REG · {plate}</div>
        <div className="qr-person">
          {name}
          <span>{plate}</span>
        </div>
      </div>
      {error && <NoticeCard tone="red">{error}</NoticeCard>}
      <InfoCard icon="shield" title={t("guardTitle")} body={t("guardBody")} />
      <Button variant="outline" icon="refresh" onClick={() => void renew()}>
        {t("renew")}
      </Button>
    </>
  );
}
