"use client";

import type {
  DeviceLinkPreview,
  EntryScanResult,
  ExitScanResult,
  ParkingSession,
} from "@chlat/contracts";
import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import {
  approveDeviceLinkAction,
  approveExitAction,
  confirmGuestEntryAction,
  scanDeviceLinkAction,
  scanEntryAction,
  scanExitAction,
  scanRegistrationAction,
} from "@/lib/guard/actions";
import { formatMoney, formatTime, splitMinutes } from "@/lib/guard/format";
import { SCAN_MODES, type ScanMode } from "@/lib/guard/paths";
import { errorKey, needsSupervisor, SIGNED_OUT } from "@/lib/guard/scan-codes";

import { ENTER_AFTER_APPROVE } from "@/lib/guard/enter-after-approve";

import { LicencePlate } from "../licence-plate";
import { CameraScanner, type CameraState } from "./camera-scanner";
import { Icon } from "./icon";
import { AppHeader, Button, StatusPill } from "./ui";

type SmartPassEntry = Extract<EntryScanResult, { kind: "SMARTPASS" }>;
type GuestEntry = Extract<EntryScanResult, { kind: "GUEST" }>;

/** Where the flow is. A scan leads to a check, a check to a done screen. */
type Step =
  | { name: "scan" }
  | { name: "entryDone"; result: SmartPassEntry }
  | { name: "guestCheck"; result: GuestEntry }
  | { name: "guestDone"; result: GuestEntry; session: ParkingSession }
  | { name: "exitCheck"; result: ExitScanResult }
  | { name: "exitDone"; result: ExitScanResult; session: ParkingSession }
  | { name: "deviceCheck"; result: DeviceLinkPreview }
  | { name: "deviceDone"; result: DeviceLinkPreview; signedOutOthers: boolean };

interface Site {
  id: string;
  name: string;
  timeZone: string;
}

const MODE_LABEL = {
  entry: "Entry",
  exit: "Exit",
  registration: "Registration",
  device: "Device",
} as const satisfies Record<ScanMode, string>;

/**
 * The scanner and every screen after a scan, as one flow on the tablet.
 *
 * | Mode | Scan | Then |
 * |---|---|---|
 * | Entry | SmartPass | "Entry successful" (the API opened the session) |
 * | Entry | guest QR | the guest's plate to compare → "Confirm entry" |
 * | Exit | exit pass | rider, motorcycle, time and fee → two checks → "Approve exit" |
 * | Registration | registration QR | the request's verification page |
 * | New phone | device QR | the member to check → "Sign in on the new phone" |
 *
 * A refused scan is one of the tablet's security states, shown in a dialog
 * that says what to do; nothing is changed when a scan is refused.
 */
export function ScanFlow({
  locale,
  initialMode,
  site,
  dashboardHref,
  registrationHref,
}: {
  locale: string;
  initialMode: ScanMode;
  site: Site;
  dashboardHref: string;
  /** The verification page, with `__ID__` for the registration id. */
  registrationHref: string;
}) {
  const t = useTranslations("guard.scan");
  const tc = useTranslations("guard.common");
  const [mode, setMode] = useState<ScanMode>(initialMode);
  const [step, setStep] = useState<Step>({ name: "scan" });
  const [error, setError] = useState<{ code: string; requestId: string | null } | null>(null);
  const [camera, setCamera] = useState<CameraState>("starting");
  const [cameraKey, setCameraKey] = useState(0);
  const [typed, setTyped] = useState("");
  const [pending, startTransition] = useTransition();

  const scanning = step.name === "scan" && !error && !pending;

  function changeMode(next: ScanMode) {
    setMode(next);
    setError(null);
    const url = new URL(window.location.href);
    url.searchParams.set("mode", next);
    window.history.replaceState(null, "", url);
  }

  function failed(result: { code: string; requestId: string | null }) {
    if (result.code === SIGNED_OUT) {
      const here = window.location.pathname + window.location.search;
      window.location.assign(`/api/session/refresh?next=${encodeURIComponent(here)}`);
      return;
    }
    setError({ code: result.code, requestId: result.requestId });
  }

  function handleScan(raw: string) {
    const text = raw.trim();
    if (!text || pending) return;
    setError(null);
    startTransition(async () => {
      if (mode === "entry") {
        const result = await scanEntryAction(site.id, text);
        if (!result.ok && result.code === "SCAN_MOTORCYCLE_NOT_VERIFIED") {
          // One QR from the first day: a member's SmartPass before approval
          // opens the motorcycle's check. Once approved there, the same QR
          // checks the motorcycle in.
          const review = await scanRegistrationAction(site.id, text);
          if (review.ok) {
            try {
              window.sessionStorage.setItem(
                ENTER_AFTER_APPROVE,
                JSON.stringify({ registrationId: review.data.id, qr: text }),
              );
            } catch {
              // Private mode: the guard scans again after approving.
            }
            window.location.assign(registrationHref.replace("__ID__", review.data.id));
            return;
          }
        }
        if (!result.ok) return failed(result);
        setStep(
          result.data.kind === "SMARTPASS"
            ? { name: "entryDone", result: result.data }
            : { name: "guestCheck", result: result.data },
        );
      } else if (mode === "exit") {
        const result = await scanExitAction(site.id, text);
        if (!result.ok) return failed(result);
        setStep({ name: "exitCheck", result: result.data });
      } else if (mode === "registration") {
        const result = await scanRegistrationAction(site.id, text);
        if (!result.ok) return failed(result);
        window.location.assign(registrationHref.replace("__ID__", result.data.id));
      } else {
        const result = await scanDeviceLinkAction(site.id, text);
        if (!result.ok) return failed(result);
        setStep({ name: "deviceCheck", result: result.data });
      }
      setTyped("");
    });
  }

  function scanNext() {
    setError(null);
    setStep({ name: "scan" });
  }

  const time = (value: string | Date | null) =>
    value ? formatTime(value, locale, site.timeZone) : "—";

  // --- the screens after a scan ------------------------------------------
  if (step.name === "entryDone") {
    return (
      <EntryDone
        result={step.result}
        siteId={site.id}
        time={time}
        dashboardHref={dashboardHref}
        onNext={scanNext}
      />
    );
  }
  if (step.name === "guestCheck" || step.name === "guestDone") {
    return (
      <GuestEntry
        step={step}
        time={time}
        dashboardHref={dashboardHref}
        onBack={scanNext}
        onNext={scanNext}
        onConfirm={() =>
          startTransition(async () => {
            const result = await confirmGuestEntryAction(step.result.session.id);
            if (!result.ok) return failed(result);
            setStep({ name: "guestDone", result: step.result, session: result.data });
          })
        }
        pending={pending}
        error={error}
        onCloseError={scanNext}
      />
    );
  }
  if (step.name === "exitCheck" || step.name === "exitDone") {
    return (
      <ExitCheck
        step={step}
        siteId={site.id}
        locale={locale}
        time={time}
        dashboardHref={dashboardHref}
        onBack={scanNext}
        onNext={scanNext}
        onApprove={() =>
          startTransition(async () => {
            const result = await approveExitAction(step.result.session.id, step.result.exitPassId);
            if (!result.ok) return failed(result);
            setStep({ name: "exitDone", result: step.result, session: result.data });
          })
        }
        pending={pending}
        error={error}
        onCloseError={scanNext}
      />
    );
  }
  if (step.name === "deviceCheck" || step.name === "deviceDone") {
    return (
      <DeviceCheck
        step={step}
        siteId={site.id}
        dashboardHref={dashboardHref}
        onBack={scanNext}
        onNext={scanNext}
        onApprove={(signOutOthers) =>
          startTransition(async () => {
            const result = await approveDeviceLinkAction(
              step.result.deviceLinkId,
              site.id,
              signOutOthers,
            );
            if (!result.ok) return failed(result);
            setStep({ name: "deviceDone", result: step.result, signedOutOthers: signOutOthers });
          })
        }
        pending={pending}
        error={error}
        onCloseError={scanNext}
      />
    );
  }

  // --- the scanner -------------------------------------------------------
  const label = MODE_LABEL[mode];
  return (
    <div className="screen scanner-screen">
      <AppHeader
        eyebrow={tc("eyebrow")}
        title={t("title")}
        backHref={dashboardHref}
        backLabel={tc("back")}
      />
      <div className="scanner-body">
        <div className="mode-switch mode-switch-four" role="tablist" aria-label={t("title")}>
          {SCAN_MODES.map((item) => (
            <button
              type="button"
              role="tab"
              key={item}
              aria-selected={mode === item}
              className={mode === item ? "active" : ""}
              onClick={() => changeMode(item)}
            >
              {t(`mode${MODE_LABEL[item]}`)}
            </button>
          ))}
        </div>
        <div className="scanner-location">
          <span className="location-pin">●</span>
          <span>
            {t("scanningAt")} <strong>{site.name}</strong>
          </span>
          <Icon name="lock" size={14} />
        </div>
        <div className="scanner-heading">
          <div>
            <span className="eyebrow">{t(`eyebrow${label}`)}</span>
            <h1>{t(`heading${label}`)}</h1>
          </div>
          <StatusPill
            tone={camera === "ready" ? "success" : camera === "blocked" ? "danger" : "muted"}
          >
            {camera === "ready" && <span className="pulse-dot" />}
            {camera === "ready"
              ? t("cameraReady")
              : camera === "blocked"
                ? t("cameraBlocked")
                : camera === "starting"
                  ? t("cameraStarting")
                  : t("cameraOff")}
          </StatusPill>
        </div>

        <div className={`camera-preview ${pending ? "qr-detected" : ""}`}>
          <CameraScanner
            key={cameraKey}
            active={scanning}
            onScan={handleScan}
            onState={setCamera}
          />
          <div className="scan-frame" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
            <div className="scan-line" />
          </div>
          {camera === "blocked" && (
            <div className="camera-blocked" role="status">
              <Icon name="camera" size={30} />
              <strong>{t("cameraBlocked")}</strong>
              <span>{t("cameraBlockedBody")}</span>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setCameraKey((n) => n + 1)}
              >
                {t("startCamera")}
              </button>
            </div>
          )}
          {camera === "ready" && !pending && <p className="camera-aim">{t("aim")}</p>}
          {pending && (
            <div className="scan-detected-badge" role="status">
              <span>
                <Icon name="check" size={17} />
              </span>
              <div>
                <strong>{t("detected")}</strong>
                <small>{t("validating")}</small>
              </div>
            </div>
          )}
        </div>

        <form
          className="manual-code"
          onSubmit={(event) => {
            event.preventDefault();
            handleScan(typed);
          }}
        >
          <label>
            <span>{t("typeTitle")}</span>
            <input
              name="code"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              placeholder={t("typeLabel")}
              aria-label={t("typeLabel")}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              maxLength={200}
            />
          </label>
          <button
            type="submit"
            className="button button-primary"
            disabled={!typed.trim() || pending}
          >
            {pending ? t("checking") : t("typeSubmit")}
          </button>
        </form>

        <div className="permission-row">
          <span>
            <Icon name="wifi" size={18} />
            {t("encrypted")}
          </span>
          <a className="permission-cancel" href={dashboardHref}>
            <Icon name="back" size={16} /> {t("cancel")}
          </a>
        </div>
      </div>
      {error && <ScanError error={error} onClose={scanNext} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The refused-scan dialog
// ---------------------------------------------------------------------------

function ScanError({
  error,
  onClose,
}: {
  error: { code: string; requestId: string | null };
  onClose: () => void;
}) {
  const te = useTranslations("guard.errors");
  const tc = useTranslations("guard.common");
  const key = errorKey(error.code);
  return (
    <div
      className="modal-backdrop"
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="scan-error-title"
    >
      <div className="security-modal">
        <div className="modal-alert">
          <span>
            <Icon name="alert" size={30} />
          </span>
          <div>
            <small>{te("title")}</small>
            <h2 id="scan-error-title">{te(`${key}.title`)}</h2>
            <p>{te(`${key}.body`)}</p>
          </div>
        </div>
        <div className="warning-box">
          <Icon name="shield" size={21} />
          <span>
            <strong>{needsSupervisor(key) ? te("supervisor") : te("blocked")}</strong>
            {te("blockedBody")}
          </span>
        </div>
        {error.requestId && error.requestId !== "unknown" && (
          <p className="scan-error-request">
            {tc("requestId")}: {error.requestId}
          </p>
        )}
        <div className="modal-actions modal-actions-single">
          <Button onClick={onClose}>
            <Icon name="scan" size={19} /> {te("scanAgain")}
          </Button>
        </div>
      </div>
    </div>
  );
}

/** A refusal while a check screen is open (e.g. the network dropped): back to the scanner. */
function InlineError({
  error,
  onClose,
}: {
  error: { code: string; requestId: string | null } | null;
  onClose: () => void;
}) {
  if (!error) return null;
  return <ScanError error={error} onClose={onClose} />;
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

function SuccessHeader({ title, sub }: { title: string; sub: string }) {
  const ts = useTranslations("guard.success");
  return (
    <>
      <div className="success-orbit">
        <span>
          <Icon name="check" size={44} />
        </span>
      </div>
      <span className="success-kicker">
        <Icon name="shield" size={15} /> {ts("kicker")}
      </span>
      <h1>{title}</h1>
      <p className="success-sub">{sub}</p>
    </>
  );
}

function SuccessActions({ dashboardHref, onNext }: { dashboardHref: string; onNext: () => void }) {
  const ts = useTranslations("guard.success");
  const tc = useTranslations("guard.common");
  return (
    <div className="success-actions entry-success-actions">
      <Button className="button-wide" onClick={onNext}>
        <Icon name="scan" size={20} /> {ts("scanNext")}
      </Button>
      <a className="button button-secondary button-wide" href={dashboardHref}>
        {tc("backToDashboard")}
      </a>
    </div>
  );
}

function ConfirmationHeader({ dashboardHref }: { dashboardHref: string }) {
  const tc = useTranslations("guard.common");
  const ts = useTranslations("guard.success");
  return (
    <AppHeader
      eyebrow={tc("eyebrow")}
      title={ts("header")}
      backHref={dashboardHref}
      backLabel={tc("backToDashboard")}
    />
  );
}

function EntryDone({
  result,
  siteId,
  time,
  dashboardHref,
  onNext,
}: {
  result: SmartPassEntry;
  siteId: string;
  time: (value: string | Date | null) => string;
  dashboardHref: string;
  onNext: () => void;
}) {
  const t = useTranslations("guard.entry");
  const { session, rider, motorcycle } = result;
  const model = `${motorcycle.brand} ${motorcycle.model}, ${motorcycle.colour}`;
  return (
    <div className="screen success-screen entry-success-page">
      <ConfirmationHeader dashboardHref={dashboardHref} />
      <main className="success-body entry-success-body">
        <SuccessHeader title={t("title")} sub={t("sub")} />
        <div className="receipt-card entry-session-card">
          <div className="receipt-top">
            <span>{t("session")}</span>
            <StatusPill>{t("parked")}</StatusPill>
          </div>
          <div className="entry-session-primary">
            <RiderPhoto
              siteId={siteId}
              registrationId={rider.hasPhoto ? rider.registrationId : null}
              alt={rider.fullName ?? ""}
              fallback={
                <span className="entry-avatar" aria-hidden="true">
                  <Icon name="id" size={30} />
                </span>
              }
            />
            <div className="entry-rider-block">
              <small>{t("rider")}</small>
              <strong>{rider.fullName ?? "—"}</strong>
              <span>SmartPass</span>
            </div>
            <div className="entry-plate-block">
              <small>{t("plate")}</small>
              <LicencePlate
                number={session.plateIdOriginal}
                province={session.plateProvince}
                size="sm"
              />
            </div>
          </div>
          <div className="entry-session-details">
            <span>
              <small>{t("motorcycle")}</small>
              <strong>{model}</strong>
            </span>
            <span>
              <small>{t("entryTime")}</small>
              <strong>{time(session.entryAt)}</strong>
            </span>
            <span>
              <small>{t("method")}</small>
              <strong>SmartPass</strong>
            </span>
          </div>
          <div className="receipt-note">
            <Icon name="shield" size={20} />
            <span>{t("compare", { motorcycle: model, plate: session.plateIdOriginal })}</span>
          </div>
        </div>
        <SuccessActions dashboardHref={dashboardHref} onNext={onNext} />
      </main>
    </div>
  );
}

function GuestEntry({
  step,
  time,
  dashboardHref,
  onBack,
  onNext,
  onConfirm,
  pending,
  error,
  onCloseError,
}: {
  step: Extract<Step, { name: "guestCheck" | "guestDone" }>;
  time: (value: string | Date | null) => string;
  dashboardHref: string;
  onBack: () => void;
  onNext: () => void;
  onConfirm: () => void;
  pending: boolean;
  error: { code: string; requestId: string | null } | null;
  onCloseError: () => void;
}) {
  const t = useTranslations("guard.entry");
  const tc = useTranslations("guard.common");
  const [plateOk, setPlateOk] = useState(false);
  const plate = step.result.session.plateIdOriginal;
  const province = step.result.session.plateProvince;

  if (step.name === "guestDone") {
    return (
      <div className="screen success-screen entry-success-page">
        <ConfirmationHeader dashboardHref={dashboardHref} />
        <main className="success-body entry-success-body">
          <SuccessHeader title={t("guestDoneTitle")} sub={t("guestDoneSub")} />
          <div className="receipt-card entry-session-card">
            <div className="receipt-top">
              <span>{t("session")}</span>
              <StatusPill>{t("parked")}</StatusPill>
            </div>
            <div className="entry-session-primary">
              <span className="entry-avatar" aria-hidden="true">
                <Icon name="users" size={30} />
              </span>
              <div className="entry-rider-block">
                <small>{t("rider")}</small>
                <strong>{t("guestRider")}</strong>
                <span>QR</span>
              </div>
              <div className="entry-plate-block">
                <small>{t("plate")}</small>
                <LicencePlate number={plate} province={province} size="sm" />
              </div>
            </div>
            <div className="entry-session-details">
              <span>
                <small>{t("entryTime")}</small>
                <strong>{time(step.session.entryAt)}</strong>
              </span>
            </div>
            <div className="receipt-note">
              <Icon name="shield" size={20} />
              <span>{t("guestNote")}</span>
            </div>
          </div>
          <SuccessActions dashboardHref={dashboardHref} onNext={onNext} />
        </main>
      </div>
    );
  }

  return (
    <div className="screen verification-screen">
      <header className="app-header">
        <div className="header-leading">
          <button type="button" className="icon-button" onClick={onBack} aria-label={tc("back")}>
            <Icon name="back" />
          </button>
          <div>
            <span className="eyebrow">{tc("eyebrow")}</span>
            <strong>{t("guestTitle")}</strong>
          </div>
        </div>
      </header>
      <main className="verification-body">
        <div className="verification-intro">
          <div>
            <span className="eyebrow">{t("guestEyebrow")}</span>
            <h1>{t("guestHeading")}</h1>
            <p>{t("guestBody")}</p>
          </div>
        </div>
        <section className="guest-plate-card">
          <small>{t("guestPlate")}</small>
          <LicencePlate number={plate} province={province} size="lg" />
        </section>
        <section className="exit-guard-confirmation">
          <div className="exit-confirmation-options exit-confirmation-single">
            <button
              type="button"
              role="checkbox"
              aria-checked={plateOk}
              className={plateOk ? "checked" : ""}
              onClick={() => setPlateOk(!plateOk)}
            >
              <span className="checkbox">{plateOk && <Icon name="check" size={16} />}</span>
              <strong>{t("guestCheck")}</strong>
            </button>
          </div>
        </section>
        <div className="sticky-actions">
          <Button variant="secondary" onClick={onBack} disabled={pending}>
            {tc("cancel")}
          </Button>
          <Button onClick={onConfirm} disabled={!plateOk || pending}>
            {pending ? tc("working") : t("confirm")} <Icon name="chevron" size={19} />
          </Button>
        </div>
      </main>
      <InlineError error={error} onClose={onCloseError} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Exit
// ---------------------------------------------------------------------------

function ExitCheck({
  step,
  siteId,
  locale,
  time,
  dashboardHref,
  onBack,
  onNext,
  onApprove,
  pending,
  error,
  onCloseError,
}: {
  step: Extract<Step, { name: "exitCheck" | "exitDone" }>;
  siteId: string;
  locale: string;
  time: (value: string | Date | null) => string;
  dashboardHref: string;
  onBack: () => void;
  onNext: () => void;
  onApprove: () => void;
  pending: boolean;
  error: { code: string; requestId: string | null } | null;
  onCloseError: () => void;
}) {
  const t = useTranslations("guard.exit");
  const tc = useTranslations("guard.common");
  const [checks, setChecks] = useState([false, false]);
  const { result } = step;
  const { session, rider, motorcycle } = result;
  const guest = rider.kind === "GUEST";
  const fee = formatMoney(result.fee.amountMinor, result.fee.currency, locale);
  const duration = t("minutes", splitMinutes(result.durationMinutes));
  const paid = result.paymentStatus === "PAID" || result.paymentStatus === "EXEMPT";

  if (step.name === "exitDone") {
    return (
      <div className="screen success-screen">
        <ConfirmationHeader dashboardHref={dashboardHref} />
        <main className="success-body">
          <SuccessHeader title={t("doneTitle")} sub={t("doneSub")} />
          <div className="receipt-card">
            <div className="receipt-top">
              <span>{t("parkingInfo")}</span>
              <StatusPill>{t(`payment${result.paymentStatus}`)}</StatusPill>
            </div>
            <div className="receipt-person">
              <div>
                <small>{guest ? t("guest") : t("member")}</small>
                <strong>{guest ? t("guestName") : (rider.fullName ?? "—")}</strong>
              </div>
              <div className="receipt-plate">
                <small>{t("plate")}</small>
                <LicencePlate
                  number={session.plateIdOriginal}
                  province={session.plateProvince}
                  size="sm"
                />
              </div>
            </div>
            <div className="receipt-details">
              <span>
                <small>{t("entryTime")}</small>
                <b>{time(session.entryAt)}</b>
              </span>
              <span>
                <small>{t("exitTime")}</small>
                <b>{time(step.session.exitAt)}</b>
              </span>
              <span>
                <small>{t("duration")}</small>
                <b>{duration}</b>
              </span>
              <span>
                <small>{t("fee")}</small>
                <b>{fee}</b>
              </span>
            </div>
            <div className="receipt-note">
              <Icon name="shield" size={18} />
              <span>{t("passUsed")}</span>
            </div>
          </div>
          <SuccessActions dashboardHref={dashboardHref} onNext={onNext} />
        </main>
      </div>
    );
  }

  return (
    <div className="screen verification-screen exit-verification-screen">
      <header className="app-header">
        <div className="header-leading">
          <button type="button" className="icon-button" onClick={onBack} aria-label={tc("back")}>
            <Icon name="back" />
          </button>
          <div>
            <span className="eyebrow">{tc("eyebrow")}</span>
            <strong>{t("title")}</strong>
          </div>
        </div>
      </header>
      <main className="verification-body">
        <div className="verification-intro">
          <div>
            <span className="eyebrow">{t("eyebrow")}</span>
            <h1>{t("heading")}</h1>
          </div>
          <StatusPill tone={paid ? "success" : "warning"}>
            <Icon name="shield" size={14} /> {t(`payment${result.paymentStatus}`)}
          </StatusPill>
        </div>
        <div className="identity-grid">
          <article className="info-card person-card person-card-text-only">
            <div className="card-label">
              <Icon name={guest ? "users" : "id"} size={17} />
              {t("rider")}
            </div>
            {!guest && (
              <RiderPhoto
                siteId={siteId}
                registrationId={rider.hasPhoto ? rider.registrationId : null}
                alt={rider.fullName ?? ""}
                large
                fallback={<p className="gate-photo-missing">{t("noPhoto")}</p>}
              />
            )}
            <div className="identity-primary">
              <div>
                <small>{guest ? t("guest") : t("member")}</small>
                <strong>{guest ? t("guestName") : (rider.fullName ?? "—")}</strong>
              </div>
              <StatusPill tone="blue">{guest ? t("guest") : t("member")}</StatusPill>
            </div>
          </article>
          <article className="info-card vehicle-card">
            <div className="card-label">
              <Icon name="bike" size={17} />
              {t("motorcycle")}
            </div>
            <div className="plate-row">
              <div>
                <small>{t("plate")}</small>
                <LicencePlate number={session.plateIdOriginal} province={session.plateProvince} />
              </div>
            </div>
            {motorcycle ? (
              <div className="vehicle-meta">
                <span>
                  <small>{t("model")}</small>
                  <b>
                    {motorcycle.brand} {motorcycle.model}
                  </b>
                </span>
                <span>
                  <small>{t("colour")}</small>
                  <b>{motorcycle.colour}</b>
                </span>
              </div>
            ) : (
              <p className="vehicle-guest-note">{t("guestMotorcycle")}</p>
            )}
          </article>
        </div>
        <section className="parking-card">
          <div className="card-label">
            <Icon name="clock" size={17} />
            {t("parkingInfo")}
          </div>
          <div className="parking-grid">
            <span>
              <small>{t("entryTime")}</small>
              <b>{time(session.entryAt)}</b>
            </span>
            <span>
              <small>{t("duration")}</small>
              <b>{duration}</b>
            </span>
            <span>
              <small>{t("fee")}</small>
              <b>{fee}</b>
            </span>
            <span>
              <small>{t("payment")}</small>
              <StatusPill tone={paid ? "success" : "warning"}>
                {t(`payment${result.paymentStatus}`)}
              </StatusPill>
            </span>
          </div>
        </section>
        <section className="exit-guard-confirmation">
          <div>
            <span className="eyebrow">{t("confirmEyebrow")}</span>
            <h2>{t("confirmTitle")}</h2>
          </div>
          <div className="exit-confirmation-options">
            {(["checkMotorcycle", "checkRider"] as const).map((label, index) => (
              <button
                type="button"
                key={label}
                role="checkbox"
                aria-checked={checks[index]}
                className={checks[index] ? "checked" : ""}
                onClick={() =>
                  setChecks((current) => current.map((value, i) => (i === index ? !value : value)))
                }
              >
                <span className="checkbox">{checks[index] && <Icon name="check" size={16} />}</span>
                <strong>{t(label)}</strong>
              </button>
            ))}
          </div>
        </section>
        <div className="sticky-actions">
          <Button variant="secondary" onClick={onBack} disabled={pending}>
            {tc("cancel")}
          </Button>
          <Button onClick={onApprove} disabled={!checks.every(Boolean) || pending}>
            {pending ? tc("working") : t("approve")} <Icon name="chevron" size={19} />
          </Button>
        </div>
      </main>
      <InlineError error={error} onClose={onCloseError} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// A member's new phone
// ---------------------------------------------------------------------------

function DeviceCheck({
  step,
  siteId,
  dashboardHref,
  onBack,
  onNext,
  onApprove,
  pending,
  error,
  onCloseError,
}: {
  step: Extract<Step, { name: "deviceCheck" | "deviceDone" }>;
  siteId: string;
  dashboardHref: string;
  onBack: () => void;
  onNext: () => void;
  onApprove: (signOutOthers: boolean) => void;
  pending: boolean;
  error: { code: string; requestId: string | null } | null;
  onCloseError: () => void;
}) {
  const t = useTranslations("guard.device");
  const tc = useTranslations("guard.common");
  const [identityOk, setIdentityOk] = useState(false);
  const [signOutOthers, setSignOutOthers] = useState(false);
  const { member, motorcycles } = step.result;

  if (step.name === "deviceDone") {
    return (
      <div className="screen success-screen">
        <ConfirmationHeader dashboardHref={dashboardHref} />
        <main className="success-body">
          <SuccessHeader title={t("doneTitle")} sub={t("doneBody", { name: member.fullName })} />
          {step.signedOutOthers && (
            <div className="receipt-card">
              <div className="receipt-note">
                <Icon name="lock" size={18} />
                <span>{t("doneOthers")}</span>
              </div>
            </div>
          )}
          <SuccessActions dashboardHref={dashboardHref} onNext={onNext} />
        </main>
      </div>
    );
  }

  return (
    <div className="screen verification-screen">
      <header className="app-header">
        <div className="header-leading">
          <button type="button" className="icon-button" onClick={onBack} aria-label={tc("back")}>
            <Icon name="back" />
          </button>
          <div>
            <span className="eyebrow">{tc("eyebrow")}</span>
            <strong>{t("title")}</strong>
          </div>
        </div>
      </header>
      <main className="verification-body">
        <div className="verification-intro">
          <div>
            <span className="eyebrow">{t("eyebrow")}</span>
            <h1>{t("heading")}</h1>
            <p>{t("body")}</p>
          </div>
        </div>
        <section className="registration-student-card rider-review-card">
          <div className="registration-card-heading">
            <span className="registration-card-icon">
              <Icon name="id" size={22} />
            </span>
            <div>
              <span>{t("member")}</span>
              <h2>{member.fullName}</h2>
            </div>
          </div>
          <RiderPhoto
            siteId={siteId}
            registrationId={step.result.photoRegistrationId}
            alt={member.fullName}
            large
            fallback={<p className="gate-photo-missing">{t("noPhoto")}</p>}
          />
          <div className="rider-detail-grid">
            <span>
              <small>{t("phone")}</small>
              <strong>{member.phone}</strong>
            </span>
            <span className="institution-detail">
              <small>{t("institution")}</small>
              <strong>{member.institution}</strong>
            </span>
            {member.studentId && (
              <span>
                <small>{t("studentId")}</small>
                <strong>{member.studentId}</strong>
              </span>
            )}
          </div>
        </section>
        <section className="registration-motorcycle-card">
          <div className="registration-card-heading">
            <span className="registration-card-icon blue">
              <Icon name="bike" size={22} />
            </span>
            <div>
              <span>{t("motorcycles")}</span>
            </div>
          </div>
          {motorcycles.length === 0 ? (
            <p className="device-none">{t("none")}</p>
          ) : (
            <ul className="device-motorcycles">
              {motorcycles.map((item) => (
                <li key={item.id}>
                  <b className="table-plate">{item.plateIdOriginal}</b>
                  <span>
                    {item.brand} {item.model} · {item.colour}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="exit-guard-confirmation">
          <div className="exit-confirmation-options exit-confirmation-single">
            <button
              type="button"
              role="checkbox"
              aria-checked={identityOk}
              className={identityOk ? "checked" : ""}
              onClick={() => setIdentityOk(!identityOk)}
            >
              <span className="checkbox">{identityOk && <Icon name="check" size={16} />}</span>
              <strong>{t("check")}</strong>
            </button>
            <button
              type="button"
              role="checkbox"
              aria-checked={signOutOthers}
              className={signOutOthers ? "checked" : ""}
              onClick={() => setSignOutOthers(!signOutOthers)}
            >
              <span className="checkbox">{signOutOthers && <Icon name="check" size={16} />}</span>
              <strong>{t("signOutOthers")}</strong>
            </button>
          </div>
        </section>
        <div className="sticky-actions">
          <Button variant="secondary" onClick={onBack} disabled={pending}>
            {tc("cancel")}
          </Button>
          <Button onClick={() => onApprove(signOutOthers)} disabled={!identityOk || pending}>
            {pending ? tc("working") : t("approve")} <Icon name="chevron" size={19} />
          </Button>
        </div>
      </main>
      <InlineError error={error} onClose={onCloseError} />
    </div>
  );
}

/**
 * The member's registered photo, so the guard compares the face with the
 * person at the gate. Served through `/api/guard/photo` with the guard's
 * session (never a public address); the API checks the site and audits it.
 */
function RiderPhoto({
  siteId,
  registrationId,
  alt,
  large = false,
  fallback,
}: {
  siteId: string;
  registrationId: string | null;
  alt: string;
  large?: boolean;
  fallback: React.ReactNode;
}) {
  const [failed, setFailed] = useState(false);
  if (!registrationId || failed) return <>{fallback}</>;
  return (
    // A plain <img>: the photo is private and uncached, not for next/image.
    <img
      className={large ? "gate-rider-photo gate-rider-photo-large" : "gate-rider-photo"}
      src={`/api/guard/photo?registration=${registrationId}&kind=rider&site=${siteId}`}
      alt={alt}
      onError={() => setFailed(true)}
    />
  );
}
