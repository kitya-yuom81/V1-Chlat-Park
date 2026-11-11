"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, useTransition } from "react";

import {
  guestEntryAction,
  guestRecoverAction,
  guestRenewQrAction,
  guestSessionStatusAction,
} from "@/lib/rider/actions";
import { riderErrorKey, tidyPlate } from "@/lib/rider/codes";

import { LicencePlate } from "../licence-plate";
import { RiderIcon } from "./icon";
import { ProvinceSelect } from "./province-select";
import { Badge, Button, NoticeCard } from "./ui";

/**
 * A guest types their plate (Figma "Guest parking"). The API opens a session
 * waiting for the guard and returns the entry QR; both are kept in this
 * browser's cookies and the page moves on to show the QR.
 */
export function GuestStartForm({ locale, siteCode }: { locale: string; siteCode: string }) {
  const t = useTranslations("rider.guestStart");
  const te = useTranslations("rider.errors");
  const [plate, setPlate] = useState("");
  const [province, setProvince] = useState("PP");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const ok = tidyPlate(plate).length >= 2;

  return (
    <form
      className="content"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ok) return;
        setError("");
        startTransition(async () => {
          const result = await guestEntryAction(siteCode, plate, province);
          if (result.ok) window.location.assign(`/${locale}/guest`);
          else setError(te(riderErrorKey(result.code)));
        });
      }}
    >
      <div className="guest-banner">
        <span>
          <RiderIcon name="bike" size={31} />
        </span>
        <div>
          <Badge>{t("badge")}</Badge>
          <strong>{t("banner")}</strong>
        </div>
      </div>
      <div className="intro compact-intro">
        <h1 className="page-title">{t("title")}</h1>
        <p>{t("body")}</p>
      </div>
      <label className="field">
        <span className="field-label">{t("plate")}</span>
        <span className="input-wrap">
          <input
            name="plate"
            value={plate}
            maxLength={16}
            autoCapitalize="characters"
            onChange={(event) => setPlate(event.target.value)}
            placeholder={t("plateHint")}
            autoFocus
          />
        </span>
      </label>
      <ProvinceSelect value={province} onChange={setProvince} locale={locale} />
      <div className="plate-center" aria-hidden="true">
        <LicencePlate number={tidyPlate(plate) || "1AB2345"} province={province} />
      </div>
      {error && <NoticeCard tone="red">{error}</NoticeCard>}
      <div className="grow" />
      <Button type="submit" disabled={!ok || pending}>
        {pending ? t("sending") : t("submit")}
      </Button>
    </form>
  );
}

/** "New QR" when the guest's entry QR has run out. */
export function GuestRenewButton() {
  const t = useTranslations("rider.guest");
  const te = useTranslations("rider.errors");
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  return (
    <>
      {error && <NoticeCard tone="red">{error}</NoticeCard>}
      <Button
        icon="refresh"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await guestRenewQrAction();
            if (result.ok) window.location.reload();
            else setError(te(riderErrorKey(result.code)));
          })
        }
      >
        {t("newQr")}
      </Button>
    </>
  );
}

/** Reload the page when the guard checks the guest in (asked every few seconds). */
export function GuestCheckInWatcher() {
  useEffect(() => {
    const timer = window.setInterval(async () => {
      const result = await guestSessionStatusAction();
      if (result.ok && result.data.status !== "PENDING_CLAIM") window.location.reload();
    }, 4000);
    return () => window.clearInterval(timer);
  }, []);
  return null;
}

/**
 * Recover a guest's parking on this phone (Figma "Recover exit pass"): the
 * plate and the recovery code given at entry. The API checks both (and
 * limits the tries); the old browser's access stops working.
 */
export function GuestRecoverForm({ locale, siteCode }: { locale: string; siteCode: string }) {
  const t = useTranslations("rider.recover");
  const te = useTranslations("rider.errors");
  const [plate, setPlate] = useState("");
  const [province, setProvince] = useState("PP");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const ok = tidyPlate(plate).length >= 2 && code.replace(/[^A-Za-z0-9]/g, "").length === 8;

  return (
    <form
      className="content"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ok) return;
        setError("");
        startTransition(async () => {
          const result = await guestRecoverAction(siteCode, plate, code, province);
          if (result.ok) window.location.assign(`/${locale}/guest`);
          else setError(te(riderErrorKey(result.code)));
        });
      }}
    >
      <div className="intro">
        <span className="section-icon">
          <RiderIcon name="lock" size={24} />
        </span>
        <h1 className="page-title">{t("title")}</h1>
        <p>{t("body")}</p>
      </div>
      <label className="field">
        <span className="field-label">{t("plate")}</span>
        <span className="input-wrap">
          <input
            name="plate"
            value={plate}
            maxLength={16}
            autoCapitalize="characters"
            onChange={(event) => setPlate(event.target.value)}
            placeholder="1AB-2345"
          />
        </span>
      </label>
      <ProvinceSelect value={province} onChange={setProvince} locale={locale} />
      <label className="field">
        <span className="field-label">{t("code")}</span>
        <span className="input-wrap">
          <input
            name="code"
            value={code}
            maxLength={9}
            autoCapitalize="characters"
            autoComplete="off"
            onChange={(event) => setCode(event.target.value)}
            placeholder="7K3M-9QX4"
          />
        </span>
      </label>
      {error && <NoticeCard tone="red">{error}</NoticeCard>}
      <div className="info-card">
        <RiderIcon name="shield" size={21} />
        <span>
          <strong>{t("safeTitle")}</strong>
          <small>{t("safeBody")}</small>
        </span>
      </div>
      <div className="grow" />
      <Button type="submit" disabled={!ok || pending}>
        {pending ? t("sending") : t("submit")}
      </Button>
    </form>
  );
}
