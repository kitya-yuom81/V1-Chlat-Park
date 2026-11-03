"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";

import { Link } from "@/lib/i18n/navigation";

/**
 * The last safety net of the admin console.
 *
 * Every expected failure — the API down, a refused filter, no access — is
 * already a message inside the page (`ErrorNotice`, `FilterProblem`,
 * `Forbidden`). This boundary is for the unexpected: a bug that throws while
 * a page renders. It keeps the side navigation, says what happened in the
 * reader's language, and offers to try again. The error's text is never
 * shown: in production Next.js replaces it with a digest anyway, and a stack
 * trace is no use to an administrator.
 */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("admin.state");
  const router = useRouter();

  useEffect(() => {
    // The browser console is where a developer looks; the digest matches the
    // server log line.
    console.error(error);
  }, [error]);

  function tryAgain() {
    // `refresh` fetches the page again on the server; `reset` clears this
    // boundary once the new page arrives.
    startTransition(() => {
      router.refresh();
      reset();
    });
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-16 text-center">
      <div role="alert">
        <h1 className="text-xl font-bold text-ink-950">{t("errorTitle")}</h1>
        <p className="mt-2 text-ink-600">{t("errorBody")}</p>
      </div>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={tryAgain}
          className="rounded-md bg-ink-950 px-4 py-2 text-sm font-medium text-white hover:opacity-90"
        >
          {t("retry")}
        </button>
        <Link
          href="/admin"
          className="rounded-md border border-ink-200 px-4 py-2 text-sm font-medium text-ink-700 hover:bg-ink-50"
        >
          {t("backToDashboard")}
        </Link>
      </div>
      {error.digest && (
        <p className="mt-6 text-xs text-ink-400">
          {t("requestId")}: {error.digest}
        </p>
      )}
    </main>
  );
}
