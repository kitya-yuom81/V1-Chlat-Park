"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Icon } from "@/components/guard/icon";
import { Button, StatusPill } from "@/components/guard/ui";
import {
  approveRegistrationAction,
  rejectRegistrationAction,
  scanEntryAction,
} from "@/lib/guard/actions";
import { ENTER_AFTER_APPROVE } from "@/lib/guard/enter-after-approve";
import { errorKey, SIGNED_OUT } from "@/lib/guard/scan-codes";

/** The SmartPass scanned at the entry before approval, if this tab kept one. */
function readEnterNote(): { registrationId?: string; qr?: string } | null {
  try {
    const raw = window.sessionStorage.getItem(ENTER_AFTER_APPROVE);
    window.sessionStorage.removeItem(ENTER_AFTER_APPROVE);
    return raw ? (JSON.parse(raw) as { registrationId?: string; qr?: string }) : null;
  } catch {
    return null;
  }
}

const CHECKS = ["checkRider", "checkMotorcycle", "checkPlate"] as const;
const REASONS = ["reasonIdentity", "reasonMotorcycle", "reasonPlate", "reasonIncomplete"] as const;

/**
 * The guard's decision on one registration: three checks, then Approve; or
 * Reject with a reason. The API re-checks everything (all three ticks, both
 * photos, still pending) — the tablet only collects the guard's answer.
 */
export default function RegistrationReview({
  registrationId,
  siteId,
  listHref,
  name,
  plate,
  motorcycleLabel,
  photosReady,
}: {
  registrationId: string;
  siteId: string;
  listHref: string;
  name: string;
  plate: string;
  motorcycleLabel: string;
  photosReady: boolean;
}) {
  const t = useTranslations("guard.review");
  const te = useTranslations("guard.errors");
  const tc = useTranslations("guard.common");
  const [checked, setChecked] = useState<boolean[]>(CHECKS.map(() => false));
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<"approved" | "rejected" | null>(null);
  const [entered, setEntered] = useState<"yes" | "failed" | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState<string>("");
  const [otherText, setOtherText] = useState("");

  const allChecked = checked.every(Boolean);
  const reasonText = reason === "reasonOther" ? otherText.trim() : reason ? t(reason) : "";

  function fail(code: string) {
    if (code === SIGNED_OUT) {
      window.location.assign(
        `/api/session/refresh?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
      );
      return;
    }
    // A missing photo is refused by the API as a validation error.
    setError(code === "VALIDATION_FAILED" ? t("photosMissing") : te(`${errorKey(code)}.body`));
  }

  function approve() {
    setError(null);
    startTransition(async () => {
      const result = await approveRegistrationAction(registrationId, siteId);
      if (!result.ok) return fail(result.code);
      setDone("approved");
      // Scanned at the entry before approval: the same SmartPass checks in now.
      const note = readEnterNote();
      if (note?.registrationId === registrationId && typeof note.qr === "string") {
        const entry = await scanEntryAction(siteId, note.qr);
        setEntered(entry.ok ? "yes" : "failed");
      }
    });
  }

  function reject() {
    if (!reasonText) return;
    setError(null);
    startTransition(async () => {
      const result = await rejectRegistrationAction(registrationId, siteId, reasonText);
      if (result.ok) {
        setRejecting(false);
        setDone("rejected");
      } else {
        setRejecting(false);
        fail(result.code);
      }
    });
  }

  return (
    <>
      <section className="guard-review-checks">
        <div className="registration-check-heading">
          <div>
            <span className="eyebrow">{t("checksEyebrow")}</span>
            <h2>{t("checksTitle")}</h2>
          </div>
          <span>
            {t("checksDone", { done: checked.filter(Boolean).length, total: CHECKS.length })}
          </span>
        </div>
        <div className="guard-check-list">
          {CHECKS.map((check, index) => (
            <button
              type="button"
              key={check}
              role="checkbox"
              aria-checked={checked[index]}
              className={checked[index] ? "checked" : ""}
              onClick={() =>
                setChecked((current) => current.map((value, i) => (i === index ? !value : value)))
              }
            >
              <span className="registration-checkbox">
                {checked[index] && <Icon name="check" size={18} />}
              </span>
              <strong>{t(check)}</strong>
            </button>
          ))}
        </div>
      </section>

      {!photosReady && (
        <p className="review-warning" role="status">
          <Icon name="alert" size={18} />
          {t("photosMissing")}
        </p>
      )}
      {error && (
        <p className="review-error" role="alert">
          <Icon name="alert" size={18} />
          {error}
        </p>
      )}

      <div className="registration-actions">
        <Button variant="danger" onClick={() => setRejecting(true)} disabled={pending}>
          {t("reject")}
        </Button>
        <Button onClick={approve} disabled={!allChecked || !photosReady || pending}>
          {pending ? tc("working") : t("approve")} <Icon name="check" size={20} />
        </Button>
      </div>

      {rejecting && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-title"
        >
          <div className="rejection-dialog">
            <div className="rejection-heading">
              <span>
                <Icon name="alert" size={27} />
              </span>
              <div>
                <small>{t("rejectEyebrow")}</small>
                <h2 id="reject-title">{t("rejectTitle")}</h2>
                <p>{t("rejectBody")}</p>
              </div>
            </div>
            <div className="rejection-reasons" role="radiogroup">
              {[...REASONS, "reasonOther" as const].map((item) => (
                <button
                  type="button"
                  key={item}
                  role="radio"
                  aria-checked={reason === item}
                  className={reason === item ? "selected" : ""}
                  onClick={() => setReason(item)}
                >
                  <span className="reason-radio">{reason === item && <i />}</span>
                  {t(item)}
                </button>
              ))}
            </div>
            {reason === "reasonOther" && (
              <label className="reject-other">
                <span>{t("otherLabel")}</span>
                <textarea
                  value={otherText}
                  maxLength={500}
                  rows={2}
                  onChange={(event) => setOtherText(event.target.value)}
                />
              </label>
            )}
            <div className="rejection-warning">
              <Icon name="alert" size={18} />
              {t("rejectWarning")}
            </div>
            <div className="modal-actions">
              <Button variant="secondary" onClick={() => setRejecting(false)} disabled={pending}>
                {tc("cancel")}
              </Button>
              <Button variant="danger" disabled={!reasonText || pending} onClick={reject}>
                {pending ? tc("working") : t("confirmReject")}
              </Button>
            </div>
          </div>
        </div>
      )}

      {done && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="done-title"
        >
          {done === "approved" ? (
            <div className="approval-dialog">
              <span className="approval-dialog-icon">
                <Icon name="check" size={36} />
              </span>
              <StatusPill>{t("statusUpdated")}</StatusPill>
              <h2 id="done-title">{t("approvedTitle")}</h2>
              <p>{t("approvedBody", { name, plate })}</p>
              {entered && (
                <p className={entered === "yes" ? "approval-entered" : "review-warning"}>
                  {entered === "yes" ? t("enteredAfterApprove") : t("enterAfterApproveFailed")}
                </p>
              )}
              <div className="approval-summary">
                <span>
                  <small>{t("riderInfo")}</small>
                  <strong>{name}</strong>
                </span>
                <span>
                  <small>{t("motorcycleInfo")}</small>
                  <strong>{motorcycleLabel}</strong>
                </span>
              </div>
              <a className="button button-primary button-wide" href={listHref}>
                {t("backToRequests")}
              </a>
            </div>
          ) : (
            <div className="rejection-dialog">
              <div className="rejection-confirmed">
                <span className="rejected-icon">
                  <Icon name="alert" size={34} />
                </span>
                <StatusPill tone="warning">{t("statusUpdated")}</StatusPill>
                <h2 id="done-title">{t("rejectedTitle")}</h2>
                <div className="rejected-reason">
                  <small>{t("rejectedReason")}</small>
                  <strong>{reasonText}</strong>
                </div>
                <a className="button button-primary button-wide" href={listHref}>
                  {t("backToRequests")}
                </a>
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
