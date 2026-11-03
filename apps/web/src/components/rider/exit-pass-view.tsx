"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  guestExitPassAction,
  guestSessionStatusAction,
  memberExitPassAction,
  memberSessionStatusAction,
} from "@/lib/rider/actions";
import { onPhoneClock, riderErrorKey, SIGNED_OUT } from "@/lib/rider/codes";

import { Countdown } from "./live-duration";
import { RiderIcon } from "./icon";
import { QrCode } from "./qr-code";
import { Badge, Button, InfoCard, NoticeCard, SuccessIcon } from "./ui";

/**
 * The exit pass (Figma "Secure exit pass"): issued by the API only after the
 * fee is paid, single-use and short-lived. When it runs out the rider asks
 * for a new one (the old one stops working). The page asks the API every few
 * seconds whether the guard let the motorcycle out, and then says so.
 */
export function ExitPassView({
  mode,
  sessionId,
  name,
  plate,
  payHref,
  doneHref,
  recoverHref,
}: {
  mode: "member" | "guest";
  sessionId: string | null;
  name: string;
  plate: string;
  payHref: string;
  doneHref: string;
  recoverHref?: string;
}) {
  const t = useTranslations("rider.exit");
  const te = useTranslations("rider.errors");
  const [pass, setPass] = useState<{ token: string; expiresAt: string } | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "expired" | "done" | "unpaid" | "error">(
    "loading",
  );
  const [error, setError] = useState("");
  const started = useRef(false);

  const issue = useCallback(async () => {
    // Drop the old pass first: an expired QR must never look ready while the
    // new one is on its way.
    setPass(null);
    setState("loading");
    const result =
      mode === "member" ? await memberExitPassAction(sessionId ?? "") : await guestExitPassAction();
    if (result.ok) {
      setPass({
        token: result.data.pass.token,
        expiresAt: onPhoneClock(String(result.data.pass.expiresAt), result.serverTime),
      });
      setState("ready");
      return;
    }
    if (result.code === SIGNED_OUT) {
      window.location.assign(
        `/api/session/refresh?next=${encodeURIComponent(window.location.pathname)}`,
      );
      return;
    }
    if (result.code === "SCAN_UNPAID_FEE" || result.code === "EXIT_PAYMENT_PENDING") {
      setState("unpaid");
      return;
    }
    if (result.code === "EXIT_NOT_ACTIVE" || result.code === "PARK_INVALID_TRANSITION") {
      setState("done");
      return;
    }
    setError(te(riderErrorKey(result.code)));
    setState("error");
  }, [mode, sessionId, te]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void issue();
  }, [issue]);

  useEffect(() => {
    if (state !== "ready" && state !== "expired") return;
    const timer = window.setInterval(async () => {
      const result =
        mode === "member"
          ? await memberSessionStatusAction(sessionId ?? "")
          : await guestSessionStatusAction();
      if (result.ok && result.data.status === "COMPLETED") setState("done");
    }, 3000);
    return () => window.clearInterval(timer);
  }, [state, mode, sessionId]);

  const onEnd = useCallback(
    () => setState((current) => (current === "ready" ? "expired" : current)),
    [],
  );

  if (state === "done") {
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

  if (state === "unpaid") {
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

  return (
    <div className="content qr-screen">
      <div className="status-heading">
        {state !== "loading" && (
          <Badge tone={state === "expired" ? "red" : "green"}>
            {state === "expired" ? t("expired") : t("ready")}
          </Badge>
        )}
        {pass && state === "ready" && (
          <p>
            {t("expiresIn")} <Countdown until={pass.expiresAt} onEnd={onEnd} />
          </p>
        )}
      </div>
      <div className="qr-card exit-card">
        <span className="exit-lock">
          <RiderIcon name="lock" size={19} />
        </span>
        {pass ? (
          <QrCode value={pass.token} faded={state === "expired"} label={t("qrLabel")} />
        ) : (
          <div className="qr-code qr-loading" aria-busy="true" />
        )}
        <div className="qr-id">EXIT · {plate}</div>
        <div className="qr-person">
          {name}
          <span>{plate}</span>
        </div>
      </div>
      {state === "error" && <NoticeCard tone="red">{error}</NoticeCard>}
      <InfoCard icon="shield" title={t("singleUse")} body={t("singleUseBody")} />
      {(state === "expired" || state === "error") && (
        <Button icon="refresh" onClick={() => void issue()}>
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
