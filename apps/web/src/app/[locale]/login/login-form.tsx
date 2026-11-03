"use client";

import { useActionState } from "react";

import { signInAction, type SignInState } from "@/lib/auth/actions";

interface Labels {
  email: string;
  password: string;
  submit: string;
  submitting: string;
  invalid: string;
  suspended: string;
  rateLimited: string;
  unavailable: string;
}

/** The sign-in form. The password goes to the server action, never into the URL. */
export function LoginForm({
  locale,
  next,
  labels,
}: {
  locale: string;
  next: string;
  labels: Labels;
}) {
  const [state, action, pending] = useActionState<SignInState, FormData>(signInAction, {
    error: null,
    email: "",
  });

  return (
    <form action={action} className="mt-6 space-y-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next} />

      <div>
        <label htmlFor="email" className="block text-sm font-medium text-ink-700">
          {labels.email}
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          defaultValue={state.email}
          required
          className="mt-1 w-full rounded-md border border-ink-300 px-3 py-2 text-sm"
        />
      </div>

      <div>
        <label htmlFor="password" className="block text-sm font-medium text-ink-700">
          {labels.password}
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="mt-1 w-full rounded-md border border-ink-300 px-3 py-2 text-sm"
        />
      </div>

      {state.error && (
        <p role="alert" className="text-sm text-red-700">
          {labels[state.error]}
        </p>
      )}

      <button type="submit" className="btn btn-primary w-full" disabled={pending}>
        {pending ? labels.submitting : labels.submit}
      </button>
    </form>
  );
}
