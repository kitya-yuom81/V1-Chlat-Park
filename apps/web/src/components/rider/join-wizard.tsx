"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { registerAction } from "@/lib/rider/actions";
import { riderErrorKey, tidyPlate, toE164 } from "@/lib/rider/codes";

import { LicencePlate } from "../licence-plate";
import { RiderIcon } from "./icon";
import { ProvinceSelect } from "./province-select";
import { Button, NoticeCard } from "./ui";

type Step = "choose" | "phone" | "details" | "motorcycle";

/**
 * Becoming a member (Figma: Select → Phone → Student information → Register
 * motorcycle → Registration submitted), then the two photos the guard
 * compares with.
 *
 * Nothing is sent until the motorcycle step: then `POST /members/register`
 * creates the member, signs this browser in, and the registration page
 * follows (photos, then the QR). No password and no passkey — the phone
 * number, once (ADR-014).
 */
export function JoinWizard({
  locale,
  siteCode,
  defaultInstitution,
}: {
  locale: string;
  siteCode: string | null;
  defaultInstitution: string;
}) {
  const t = useTranslations("rider.join");
  const te = useTranslations("rider.errors");
  const [step, setStep] = useState<Step>("choose");
  const [phone, setPhone] = useState("");
  const [fullName, setFullName] = useState("");
  const [institution, setInstitution] = useState(defaultInstitution);
  const [studentId, setStudentId] = useState("");
  const [shared, setShared] = useState(false);
  const [plate, setPlate] = useState("");
  const [province, setProvince] = useState("PP");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [colour, setColour] = useState("");
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  const phoneOk = toE164(phone) !== null;
  const detailsOk = fullName.trim().length > 0 && institution.trim().length > 0;
  const motorcycleOk = shared
    ? tidyPlate(plate).length >= 2
    : tidyPlate(plate).length >= 2 && brand.trim() && model.trim() && colour.trim();
  const stepNumber = { choose: 0, phone: 1, details: 2, motorcycle: 3 }[step];

  function submit() {
    setError("");
    startTransition(async () => {
      // On success the action moves the browser on; only a refusal returns.
      const result = await registerAction(
        {
          phone,
          fullName,
          institution,
          studentId,
          motorcycle: shared
            ? null
            : { plateId: plate, plateProvince: province, brand, model, colour },
          sharePlateId: shared ? plate : null,
          sharePlateProvince: province,
        },
        locale,
      );
      if (!result.ok) {
        const key = riderErrorKey(result.code);
        setError(te(key));
        if (key === "phoneTaken") setStep("phone");
      }
    });
  }

  const back = (to: Step) => (
    <button type="button" className="wizard-back" onClick={() => setStep(to)}>
      <RiderIcon name="back" size={16} /> {t("back")}
    </button>
  );

  return (
    <div className="content scroll-content">
      {step !== "choose" && (
        <div className="stepper" aria-label={t("stepOf", { step: stepNumber, total: 3 })}>
          {[1, 2, 3].map((n) => (
            <span
              key={n}
              className={n < stepNumber ? "step-done" : n === stepNumber ? "step-active" : ""}
            />
          ))}
        </div>
      )}

      {step === "choose" && (
        <>
          <div className="intro">
            <span className="section-icon">
              <RiderIcon name="user" size={24} />
            </span>
            <h1 className="page-title">{t("chooseTitle")}</h1>
            <p>{t("chooseBody")}</p>
          </div>
          <button type="button" className="choice-card featured" onClick={() => setStep("phone")}>
            <span className="choice-icon">
              <RiderIcon name="id" />
            </span>
            <span className="choice-content">
              <strong>{t("member")}</strong>
              <small>{t("memberBody")}</small>
              <span className="choice-benefits">
                <RiderIcon name="check" size={14} /> {t("memberBenefits")}
              </span>
            </span>
            <RiderIcon name="chevron" />
          </button>
          {siteCode && (
            <a className="choice-card" href={`/${locale}/guest/start?site=${siteCode}`}>
              <span className="choice-icon guest-icon">
                <RiderIcon name="bike" />
              </span>
              <span className="choice-content">
                <strong>{t("guest")}</strong>
                <small>{t("guestBody")}</small>
                <span className="choice-benefits">
                  <RiderIcon name="check" size={14} /> {t("guestBenefits")}
                </span>
              </span>
              <RiderIcon name="chevron" />
            </a>
          )}
          <a className="choice-link" href={`/${locale}/signin`}>
            {t("alreadyMember")} <RiderIcon name="chevron" size={15} />
          </a>
          <div className="security-note">
            <RiderIcon name="lock" size={18} />
            <span>{t("privacy")}</span>
          </div>
        </>
      )}

      {step === "phone" && (
        <form
          className="wizard-step"
          onSubmit={(event) => {
            event.preventDefault();
            if (phoneOk) setStep("details");
          }}
        >
          <div className="intro">
            <span className="section-icon">
              <RiderIcon name="phone" size={24} />
            </span>
            <h1 className="page-title">{t("phoneTitle")}</h1>
            <p>{t("phoneBody")}</p>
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
          <span className="helper">{t("phoneHelp")}</span>
          {error && (
            <NoticeCard tone="red" icon="info">
              {error}
            </NoticeCard>
          )}
          <div className="grow" />
          <Button type="submit" disabled={!phoneOk}>
            {t("continue")}
          </Button>
          {back("choose")}
        </form>
      )}

      {step === "details" && (
        <form
          className="wizard-step"
          onSubmit={(event) => {
            event.preventDefault();
            if (detailsOk) setStep("motorcycle");
          }}
        >
          <div className="intro compact-intro">
            <h1 className="page-title">{t("detailsTitle")}</h1>
            <p>{t("detailsBody")}</p>
          </div>
          <label className="field">
            <span className="field-label">{t("fullName")}</span>
            <span className="input-wrap">
              <input
                name="fullName"
                value={fullName}
                maxLength={120}
                autoComplete="name"
                onChange={(event) => setFullName(event.target.value)}
                placeholder={t("fullNameHint")}
              />
            </span>
          </label>
          <label className="field">
            <span className="field-label">{t("studentId")}</span>
            <span className="input-wrap">
              <input
                name="studentId"
                value={studentId}
                maxLength={40}
                onChange={(event) => setStudentId(event.target.value)}
                placeholder={t("optional")}
              />
            </span>
          </label>
          <label className="field">
            <span className="field-label">{t("institution")}</span>
            <span className="input-wrap">
              <input
                name="institution"
                value={institution}
                maxLength={160}
                onChange={(event) => setInstitution(event.target.value)}
              />
            </span>
          </label>
          <div className="grow" />
          <Button type="submit" disabled={!detailsOk}>
            {t("continue")}
          </Button>
          {back("phone")}
        </form>
      )}

      {step === "motorcycle" && (
        <form
          className="wizard-step"
          onSubmit={(event) => {
            event.preventDefault();
            if (motorcycleOk && !pending) submit();
          }}
        >
          <div className="intro compact-intro">
            <h1 className="page-title">{t("motorcycleTitle")}</h1>
            <p>{t("motorcycleBody")}</p>
          </div>
          <div className="lookup-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={!shared}
              className={!shared ? "tab-active" : ""}
              onClick={() => setShared(false)}
            >
              <RiderIcon name="bike" size={17} />
              {t("ownMotorcycle")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={shared}
              className={shared ? "tab-active" : ""}
              onClick={() => setShared(true)}
            >
              <RiderIcon name="user" size={17} />
              {t("sharedMotorcycle")}
            </button>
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
          <div className="plate-center" aria-hidden="true">
            <LicencePlate number={tidyPlate(plate) || "1AB2345"} province={province} />
          </div>
          {shared ? (
            <span className="helper">{t("sharedHelp")}</span>
          ) : (
            <>
              <div className="field-grid">
                <label className="field">
                  <span className="field-label">{t("brand")}</span>
                  <span className="input-wrap">
                    <input
                      name="brand"
                      value={brand}
                      maxLength={60}
                      onChange={(event) => setBrand(event.target.value)}
                      placeholder="Honda"
                    />
                  </span>
                </label>
                <label className="field">
                  <span className="field-label">{t("model")}</span>
                  <span className="input-wrap">
                    <input
                      name="model"
                      value={model}
                      maxLength={60}
                      onChange={(event) => setModel(event.target.value)}
                      placeholder="Dream 125"
                    />
                  </span>
                </label>
              </div>
              <label className="field">
                <span className="field-label">{t("colour")}</span>
                <span className="input-wrap">
                  <input
                    name="colour"
                    value={colour}
                    maxLength={40}
                    onChange={(event) => setColour(event.target.value)}
                    placeholder={t("colourHint")}
                  />
                </span>
              </label>
            </>
          )}
          {error && (
            <NoticeCard tone="red" icon="info">
              {error}
            </NoticeCard>
          )}
          <div className="grow" />
          <Button type="submit" disabled={!motorcycleOk || pending}>
            {pending ? t("sending") : t("submit")}
          </Button>
          {back("details")}
        </form>
      )}
    </div>
  );
}
