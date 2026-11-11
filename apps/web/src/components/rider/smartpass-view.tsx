"use client";

import type { SmartPass } from "@chlat/contracts";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { changeSmartPassAction } from "@/lib/rider/actions";
import { riderErrorKey, SIGNED_OUT } from "@/lib/rider/codes";

import { LicencePlate } from "../licence-plate";
import { RiderIcon } from "./icon";
import { QrCode } from "./qr-code";
import { SaveQrButton } from "./save-qr-button";
import { Badge, Button, InfoCard, Logo, NoticeCard } from "./ui";

/**
 * The SmartPass (Figma "Parking SmartPass"): the QR a guard scans at the
 * entry. It stays the same until the member taps "Change QR" (decided 30
 * Oct) — then every older copy (a screenshot, a photo of it) stops working.
 * A member with two motorcycles chooses which one they ride today.
 */
export function SmartPassView({ passes, name }: { passes: SmartPass[]; name: string }) {
  const t = useTranslations("rider.pass");
  const te = useTranslations("rider.errors");
  const [list, setList] = useState(passes);
  const [index, setIndex] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ tone: "" | "red"; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const pass = list[index];
  if (!pass) return null;

  function change() {
    if (!pass) return;
    setMessage(null);
    startTransition(async () => {
      const result = await changeSmartPassAction(pass.registrationId);
      setConfirming(false);
      if (!result.ok) {
        if (result.code === SIGNED_OUT) {
          window.location.assign(
            `/api/session/refresh?next=${encodeURIComponent(window.location.pathname)}`,
          );
          return;
        }
        setMessage({ tone: "red", text: te(riderErrorKey(result.code)) });
        return;
      }
      setList((current) => current.map((item, i) => (i === index ? result.data : item)));
      setMessage({ tone: "", text: t("changed") });
    });
  }

  return (
    <div className="content qr-screen nav-content">
      <div className="status-heading">
        {pass.approved ? (
          <Badge tone="green">{t("verified")}</Badge>
        ) : (
          <Badge tone="amber">{t("waitingGuard")}</Badge>
        )}
        <p>{pass.approved ? t("sameUntilChange") : t("waitingGuardNote")}</p>
      </div>
      {list.length > 1 && (
        <div className="lookup-tabs" role="tablist">
          {list.map((item, i) => (
            <button
              key={item.registrationId}
              type="button"
              role="tab"
              aria-selected={i === index}
              className={i === index ? "tab-active" : ""}
              onClick={() => setIndex(i)}
            >
              <RiderIcon name="bike" size={17} />
              {item.motorcycle.plateIdOriginal}
            </button>
          ))}
        </div>
      )}
      <div className="qr-card smart-card">
        <div className="qr-card-top">
          <Logo />
          <span className="live-dot">SMARTPASS</span>
        </div>
        <QrCode
          value={pass.qrPayload}
          label={t("qrLabel", { plate: pass.motorcycle.plateIdOriginal })}
        />
        <div className="qr-person">
          {name}
          <span>
            {pass.motorcycle.brand} {pass.motorcycle.model}
          </span>
          <LicencePlate
            number={pass.motorcycle.plateIdOriginal}
            province={pass.motorcycle.plateProvince}
            size="sm"
          />
        </div>
      </div>
      <SaveQrButton
        value={pass.qrPayload}
        title={pass.motorcycle.plateIdOriginal}
        subtitle={`SmartPass · ${name}`}
        fileName={`chlatpark-smartpass-${pass.motorcycle.plateIdOriginal}`}
      />
      {message && (
        <NoticeCard tone={message.tone} icon={message.tone ? "info" : "checkCircle"}>
          {message.text}
        </NoticeCard>
      )}
      {pass.approved ? (
        <InfoCard icon="scan" title={t("entryOnly")} body={t("entryOnlyBody")} />
      ) : (
        <InfoCard icon="shield" title={t("firstScanTitle")} body={t("firstScanBody")} />
      )}
      {confirming ? (
        <div className="confirm-box" role="alertdialog" aria-labelledby="change-title">
          <strong id="change-title">{t("changeTitle")}</strong>
          <small>{t("changeBody")}</small>
          <div className="confirm-actions">
            <Button variant="secondary" onClick={() => setConfirming(false)} disabled={pending}>
              {t("keep")}
            </Button>
            <Button icon="refresh" onClick={change} disabled={pending}>
              {pending ? t("changing") : t("changeConfirm")}
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="outline" icon="refresh" onClick={() => setConfirming(true)}>
          {t("change")}
        </Button>
      )}
    </div>
  );
}
