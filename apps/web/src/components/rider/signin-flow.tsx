"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";

import { pollDeviceLinkAction, startDeviceLinkAction } from "@/lib/rider/actions";
import { onPhoneClock, riderErrorKey, toE164 } from "@/lib/rider/codes";

import { RiderIcon } from "./icon";
import { QrCode } from "./qr-code";
import { Badge, Button, InfoCard, NoticeCard } from "./ui";

/**
 * "Sign in on this phone" (ADR-014 §1): a member has no password, so a new
 * phone shows a QR, a guard scans it at the gate and checks the member, and
 * this page — asking every few seconds — is signed in the moment the guard
 * approves. The answer is the same for a number that is not registered, so
 * the page never reveals who is a member.
 */
export function SignInFlow({ locale, next }: { locale: string; next: string }) {
  const t = useTranslations("rider.signin");
  const te = useTranslations("rider.errors");
  const [phone, setPhone] = useState("");
  const [link, setLink] = useState<{ qr: string; expiresAt: string; poll: string } | null>(null);
  const [status, setStatus] = useState<"PENDING" | "APPROVED" | "EXPIRED">("PENDING");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!link || status !== "PENDING") return;
    const timer = window.setInterval(async () => {
      if (Date.parse(link.expiresAt) <= Date.now()) {
        setStatus("EXPIRED");
        return;
      }
      const result = await pollDeviceLinkAction(link.poll);
      if (!result.ok) return;
      setStatus(result.data.status);
      if (result.data.status === "APPROVED") window.location.assign(next);
    }, 3000);
    return () => window.clearInterval(timer);
  }, [link, status, next]);

  function start() {
    setError("");
    startTransition(async () => {
      const result = await startDeviceLinkAction(phone);
      if (!result.ok) {
        setError(te(riderErrorKey(result.code)));
        return;
      }
      setStatus("PENDING");
      setLink({
        qr: result.data.deviceQr.token,
        expiresAt: onPhoneClock(String(result.data.deviceQr.expiresAt), result.serverTime),
        poll: result.data.pollToken,
      });
    });
  }

  if (link) {
    return (
      <div className="content qr-screen">
        <div className="status-heading">
          <Badge tone={status === "EXPIRED" ? "red" : status === "APPROVED" ? "green" : "amber"}>
            {status === "EXPIRED"
              ? t("expired")
              : status === "APPROVED"
                ? t("approved")
                : t("waiting")}
          </Badge>
          <p>{t("showGuard")}</p>
        </div>
        <div className="qr-card">
          <QrCode value={link.qr} faded={status === "EXPIRED"} label={t("qrLabel")} />
          <div className="qr-person">
            {t("newPhone")}
            <span>{phone}</span>
          </div>
        </div>
        {status === "PENDING" && (
          <div className="waiting-payment" role="status">
            <span className="tiny-spinner" />
            <span>
              <strong>{t("waitingTitle")}</strong>
              <small>{t("waitingBody")}</small>
            </span>
          </div>
        )}
        <InfoCard icon="shield" title={t("safeTitle")} body={t("safeBody")} />
        {status === "EXPIRED" && (
          <Button icon="refresh" onClick={start} disabled={pending}>
            {t("again")}
          </Button>
        )}
        <Button variant="ghost" onClick={() => setLink(null)}>
          {t("otherNumber")}
        </Button>
      </div>
    );
  }

  return (
    <form
      className="content"
      onSubmit={(event) => {
        event.preventDefault();
        if (toE164(phone)) start();
      }}
    >
      <div className="intro">
        <span className="section-icon">
          <RiderIcon name="phone" size={24} />
        </span>
        <h1 className="page-title">{t("title")}</h1>
        <p>{t("body")}</p>
      </div>
      <label className="field">
        <span className="field-label">{t("phone")}</span>
        <span className="input-wrap">
          <span className="input-prefix">+855</span>
          <input
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            placeholder="12 345 678"
            autoFocus
          />
        </span>
      </label>
      {error && <NoticeCard tone="red">{error}</NoticeCard>}
      <InfoCard icon="info" title={t("howTitle")} body={t("howBody")} />
      <div className="grow" />
      <Button type="submit" disabled={!toE164(phone) || pending}>
        {pending ? t("sending") : t("submit")}
      </Button>
      <a className="choice-link" href={`/${locale}/join`}>
        {t("notMember")} <RiderIcon name="chevron" size={15} />
      </a>
    </form>
  );
}
