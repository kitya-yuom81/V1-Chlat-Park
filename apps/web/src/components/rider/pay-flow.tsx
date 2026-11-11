"use client";

import type { KhqrIntent, PaymentStatusResponse } from "@chlat/contracts";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";

import {
  guestPayAction,
  guestPaymentStatusAction,
  memberPayAction,
  memberPaymentStatusAction,
  platePayAction,
  platePaymentStatusAction,
  testBankAction,
} from "@/lib/rider/actions";
import { formatMoney } from "@/lib/guard/format";
import { onPhoneClock, riderErrorKey, SIGNED_OUT, type RiderActionResult } from "@/lib/rider/codes";

import { RiderIcon } from "./icon";
import { QrCode } from "./qr-code";
import { Badge, Button, Details, InfoCard, NoticeCard, SuccessIcon } from "./ui";

type Phase =
  | { name: "starting" }
  | { name: "waiting"; intent: KhqrIntent }
  | { name: "paid"; intent: KhqrIntent; status: PaymentStatusResponse }
  | { name: "failed"; intent: KhqrIntent | null; message: string };

/**
 * Paying the fee with KHQR (Figma "Pay parking fee" → "Confirming payment"
 * → "Payment successful"). The API creates the payment and the KHQR text;
 * this page draws it as a QR for the banking app and asks the API every few
 * seconds whether the bank confirmed it. Only the API's answer counts — the
 * page never decides a payment succeeded.
 *
 * In the MVP the bank is the test bank (ADR-014): it shows two buttons that
 * play the bank, so the whole flow can be tried without real money. The API
 * refuses them in production.
 */
export function PayFlow({
  mode,
  sessionId,
  siteCode = null,
  locale,
  plate,
  plateProvince = "PP",
  siteName,
  exitHref,
  backHref,
}: {
  /** `plate`: paid from the wall poster by typing the plate (no account, no credential). */
  mode: "member" | "guest" | "plate";
  sessionId: string | null;
  siteCode?: string | null;
  locale: string;
  plate: string;
  /** `plate` mode: the province the rider chose on the wall page. */
  plateProvince?: string;
  siteName: string | null;
  exitHref: string;
  backHref: string;
}) {
  const t = useTranslations("rider.pay");
  const te = useTranslations("rider.errors");
  const [phase, setPhase] = useState<Phase>({ name: "starting" });
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const handle = useCallback(
    <T,>(result: RiderActionResult<T>): T | null => {
      if (result.ok) return result.data;
      if (result.code === SIGNED_OUT) {
        window.location.assign(
          `/api/session/refresh?next=${encodeURIComponent(window.location.pathname)}`,
        );
        return null;
      }
      if (result.code === "PAYMENT_ALREADY_SETTLED") {
        window.location.assign(exitHref);
        return null;
      }
      setPhase({ name: "failed", intent: null, message: te(riderErrorKey(result.code)) });
      return null;
    },
    [exitHref, te],
  );

  const start = useCallback(async () => {
    setPhase({ name: "starting" });
    const result =
      mode === "member"
        ? await memberPayAction(sessionId ?? "")
        : mode === "plate"
          ? await platePayAction(siteCode ?? "", plate, plateProvince)
          : await guestPayAction();
    const intent = handle(result);
    if (intent && result.ok) {
      const expiresAt = onPhoneClock(String(intent.expiresAt), result.serverTime);
      setPhase({ name: "waiting", intent: { ...intent, expiresAt: new Date(expiresAt) } });
    }
  }, [mode, sessionId, siteCode, plate, plateProvince, handle]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  }, [start]);

  useEffect(() => {
    if (phase.name !== "waiting") return;
    const { intent } = phase;
    const timer = window.setInterval(async () => {
      const result =
        mode === "member"
          ? await memberPaymentStatusAction(intent.paymentId)
          : mode === "plate"
            ? await platePaymentStatusAction(siteCode ?? "", plate, intent.paymentId, plateProvince)
            : await guestPaymentStatusAction(intent.paymentId);
      if (!result.ok) return;
      if (result.data.status === "PAID" || result.data.status === "EXEMPT") {
        setPhase({ name: "paid", intent, status: result.data });
      } else if (result.data.status === "FAILED" || result.data.status === "VOIDED") {
        setPhase({ name: "failed", intent, message: t("failedBody") });
      } else if (Date.parse(String(intent.expiresAt)) <= Date.now()) {
        setPhase({ name: "failed", intent, message: t("expiredBody") });
      }
    }, 2500);
    return () => window.clearInterval(timer);
  }, [phase, mode, siteCode, plate, plateProvince, t]);

  async function playBank(result: "PAID" | "FAILED") {
    if (phase.name !== "waiting") return;
    setBusy(true);
    await testBankAction(phase.intent.paymentId, result);
    setBusy(false);
  }

  const amount = (intent: KhqrIntent) => formatMoney(intent.amountMinor, intent.currency, locale);

  if (phase.name === "starting") {
    return (
      <div className="content centered" aria-busy="true">
        <div className="processing-ring">
          <RiderIcon name="card" size={30} />
          <span />
        </div>
        <p>{t("preparing")}</p>
      </div>
    );
  }

  if (phase.name === "paid") {
    return (
      <div className="content centered">
        <SuccessIcon />
        <Badge tone="green">{t("paidBadge")}</Badge>
        <h1 className="page-title">{t("paidTitle")}</h1>
        <p>{t("paidBody")}</p>
        <div className="receipt-card">
          <div className="receipt-amount">
            <span>{t("amountPaid")}</span>
            <strong>{amount(phase.intent)}</strong>
          </div>
          <Details
            items={[
              [t("plate"), plate],
              [t("status"), t("confirmed")],
            ]}
          />
        </div>
        <div className="grow" />
        {mode === "plate" ? (
          <NoticeCard icon="shield">{t("showQrAtExit")}</NoticeCard>
        ) : (
          <a className="button button-primary" href={exitHref}>
            <RiderIcon name="shield" size={18} />
            <span>{t("getExitPass")}</span>
          </a>
        )}
      </div>
    );
  }

  if (phase.name === "failed") {
    return (
      <div className="content centered">
        <SuccessIcon error />
        <Badge tone="red">{t("failedBadge")}</Badge>
        <h1 className="page-title">{t("failedTitle")}</h1>
        <p>{phase.message}</p>
        <div className="grow" />
        <Button icon="refresh" onClick={() => void start()}>
          {t("tryAgain")}
        </Button>
        <a className="button button-secondary" href={backHref}>
          <span>{t("back")}</span>
        </a>
      </div>
    );
  }

  const { intent } = phase;
  const testBank = intent.provider === "test-bank";
  return (
    <div className="content">
      <div className="khqr-card">
        <div className="khqr-head">
          <strong>KHQR</strong>
          <span>{intent.currency}</span>
        </div>
        <div className="merchant">
          ChlatPark
          {siteName && <small>{siteName}</small>}
        </div>
        <QrCode value={intent.khqrString} label={t("qrLabel", { amount: amount(intent) })} />
        <div className="amount">{amount(intent)}</div>
        <span className="muted">{plate}</span>
      </div>
      <div className="waiting-payment" role="status">
        <span className="tiny-spinner" />
        <span>
          <strong>{t("waitingTitle")}</strong>
          <small>{t("waitingBody")}</small>
        </span>
      </div>
      <InfoCard icon="phone" title={t("scanTitle")} body={t("scanBody")} />
      {testBank && (
        <div className="test-bank" aria-label={t("testBank")}>
          <span className="demo-banner">{t("testBankNote")}</span>
          <Button onClick={() => void playBank("PAID")} disabled={busy} icon="check">
            {t("testPay")}
          </Button>
          <Button variant="ghost" onClick={() => void playBank("FAILED")} disabled={busy}>
            {t("testFail")}
          </Button>
        </div>
      )}
      {!testBank && <NoticeCard>{t("keepOpen")}</NoticeCard>}
    </div>
  );
}
