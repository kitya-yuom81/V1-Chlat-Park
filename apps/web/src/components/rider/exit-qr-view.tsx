"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";

import {
  guestRenewQrAction,
  guestSessionStatusAction,
  memberSessionStatusAction,
} from "@/lib/rider/actions";
import { riderErrorKey } from "@/lib/rider/codes";

import { RiderIcon } from "./icon";
import { LicencePlate } from "../licence-plate";
import { QrCode } from "./qr-code";
import { SaveQrButton } from "./save-qr-button";
import { Badge, Button, InfoCard, NoticeCard, SuccessIcon } from "./ui";

/**
 * The QR for the exit (ADR-014, one QR): the **same QR the rider showed at
 * the entry** — a member's SmartPass, or a guest's QR that lasts until
 * check-out. The guard scans it, checks the person (a member's photo is on
 * the tablet) and the motorcycle, and lets them out once the fee is paid.
 *
 * The page asks every few seconds whether the guard let the motorcycle out,
 * and then says so.
 */
export function ExitQrView({
  mode,
  qr,
  sessionId,
  paid,
  name,
  plate,
  plateProvince,
  payHref,
  doneHref,
  recoverHref,
}: {
  mode: "member" | "guest";
  /** The QR value, or `null` when this phone has none (a guest can get a new one). */
  qr: string | null;
  sessionId: string | null;
  /** `false` when the fee is known to be unpaid; `null` when the page cannot tell. */
  paid: boolean | null;
  name: string;
  plate: string;
  plateProvince?: string | null;
  payHref: string;
  doneHref: string;
  recoverHref?: string;
}) {
  const t = useTranslations("rider.exit");
  const te = useTranslations("rider.errors");
  const router = useRouter();
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [busy, startTransition] = useTransition();

  useEffect(() => {
    if (done) return;
    const timer = window.setInterval(async () => {
      const result =
        mode === "member"
          ? await memberSessionStatusAction(sessionId ?? "")
          : await guestSessionStatusAction();
      if (result.ok && result.data.status === "COMPLETED") setDone(true);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [done, mode, sessionId]);

  if (done) {
    return (
      <div className="content centered">
        <SuccessIcon />
        <Badge tone="green">{t("doneBadge")}</Badge>
        <h1 className="page-title">{t("doneTitle")}</h1>
        <p>{t("doneBody")}</p>
        <div className="grow" />
        <a className="button button-primary" href={doneHref}>
          <span>{mode === "member" ? t("history") : t("finish")}</span>
        </a>
      </div>
    );
  }

  if (paid === false) {
    return (
      <div className="content centered">
        <SuccessIcon error />
        <Badge tone="amber">{t("unpaidBadge")}</Badge>
        <h1 className="page-title">{t("unpaidTitle")}</h1>
        <p>{t("unpaidBody")}</p>
        <div className="grow" />
        <a className="button button-primary" href={payHref}>
          <RiderIcon name="card" size={18} />
          <span>{t("pay")}</span>
        </a>
      </div>
    );
  }

  const renew = () =>
    startTransition(async () => {
      setError("");
      const result = await guestRenewQrAction();
      if (result.ok) router.refresh();
      else setError(te(riderErrorKey(result.code)));
    });

  return (
    <div className="content qr-screen">
      <div className="status-heading">
        <Badge tone={paid ? "green" : "blue"}>{paid ? t("ready") : t("showTitle")}</Badge>
        <p>{t("sameQr")}</p>
      </div>
      <div className="qr-card exit-card">
        <span className="exit-lock">
          <RiderIcon name="lock" size={19} />
        </span>
        {qr ? (
          <QrCode value={qr} label={t("qrLabel")} />
        ) : (
          <div className="qr-code qr-loading" aria-hidden="true" />
        )}
        <div className="qr-id">EXIT · {plate}</div>
        <div className="qr-person">
          {name}
          <LicencePlate number={plate} province={plateProvince} size="sm" />
        </div>
      </div>
      {qr && (
        <SaveQrButton
          value={qr}
          title={plate}
          subtitle={name}
          fileName={`chlatpark-${mode}-${plate}`}
        />
      )}
      {!qr && <NoticeCard tone="amber">{t("missingQr")}</NoticeCard>}
      {error && <NoticeCard tone="red">{error}</NoticeCard>}
      <InfoCard icon="shield" title={t("singleUse")} body={t("singleUseBody")} />
      {mode === "member" && paid === null && (
        <a className="button button-ghost" href={payHref}>
          <RiderIcon name="card" size={18} />
          <span>{t("notPaidYet")}</span>
        </a>
      )}
      {mode === "guest" && !qr && (
        <Button icon="refresh" onClick={renew} disabled={busy}>
          {t("newPass")}
        </Button>
      )}
      {recoverHref && (
        <a className="recovery-link" href={recoverHref}>
          <RiderIcon name="lock" size={17} /> {t("lost")}
        </a>
      )}
    </div>
  );
}
