import { getTranslations } from "next-intl/server";

import { PageSkeleton } from "@/components/admin/ui";

/**
 * What every admin page shows while the server fetches its numbers.
 *
 * Next.js shows this file at once, inside the admin frame, and swaps in the
 * page when it is ready — so a slow report never leaves a blank screen. The
 * side navigation stays usable while it loads.
 */
export default async function AdminLoading() {
  const t = await getTranslations("admin.state");
  return <PageSkeleton label={t("loading")} />;
}
