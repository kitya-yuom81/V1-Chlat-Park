"use client";

import { useActionState, useState } from "react";

import { Icon } from "@/components/guard/icon";
import { guardSignInAction, type GuardSignInState } from "@/lib/guard/actions";

type Labels = Record<
  | "eyebrow"
  | "title"
  | "guardId"
  | "password"
  | "show"
  | "hide"
  | "submit"
  | "submitting"
  | "invalid"
  | "suspended"
  | "rateLimited"
  | "unavailable"
  | "staffLink",
  string
>;

const INITIAL: GuardSignInState = { error: null, guardId: "" };

/**
 * The sign-in form. After a failed try the Guard ID stays (the action sends it
 * back) and the password is cleared; the password is never in the address.
 */
export default function GuardLoginForm({
  locale,
  next,
  labels,
}: {
  locale: string;
  next: string;
  labels: Labels;
}) {
  const [state, action, pending] = useActionState(guardSignInAction, INITIAL);
  const [visible, setVisible] = useState(false);

  return (
    <form className="login-panel" action={action}>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next} />
      <div className="form-heading">
        <div>
          <span className="eyebrow">{labels.eyebrow}</span>
          <h2>{labels.title}</h2>
        </div>
      </div>

      {state.error && (
        <p role="alert" className="login-error">
          <Icon name="alert" size={18} />
          {labels[state.error]}
        </p>
      )}

      <label className="field">
        <span>{labels.guardId}</span>
        <div className="field-control">
          <Icon name="id" size={20} />
          <input
            id="guardId"
            name="guardId"
            defaultValue={state.guardId}
            key={state.guardId}
            autoComplete="username"
            autoCapitalize="characters"
            placeholder="GRD-0000"
            required
            maxLength={40}
          />
        </div>
      </label>
      <label className="field">
        <span>{labels.password}</span>
        <div className="field-control">
          <Icon name="lock" size={20} />
          <input
            id="password"
            name="password"
            type={visible ? "text" : "password"}
            autoComplete="current-password"
            required
            minLength={8}
          />
          <button type="button" className="text-action" onClick={() => setVisible(!visible)}>
            {visible ? labels.hide : labels.show}
          </button>
        </div>
      </label>
      <button type="submit" className="button button-primary button-wide" disabled={pending}>
        {pending ? labels.submitting : labels.submit} <Icon name="chevron" size={20} />
      </button>
      <a className="login-staff-link" href={`/${locale}/login`}>
        {labels.staffLink}
      </a>
    </form>
  );
}
