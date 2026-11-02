import { Link } from "@/lib/i18n/navigation";

/** The admin pages that paginate. */
type AdminPath = "/admin/sites" | "/admin/owners" | "/admin/users" | "/admin/audit";

/**
 * The cursor "next page" control.
 *
 * The API uses opaque cursors, so there is no page number and no "previous"
 * cursor: the list walks forward and the filters are preserved in the link.
 * Cursor pagination is deliberate — an offset would skip or repeat rows when
 * a session is created mid-scroll (common.ts in `@chlat/contracts`).
 */
export function Pagination({
  pathname,
  query,
  nextCursor,
  hasMore,
  label,
}: {
  pathname: AdminPath;
  query: Record<string, string | number | undefined>;
  nextCursor: string | null;
  hasMore: boolean;
  label: string;
}) {
  if (!hasMore || !nextCursor) {
    return null;
  }

  return (
    <div className="flex justify-end border-t border-ink-100 px-5 py-4">
      <Link
        href={{ pathname, query: { ...query, cursor: nextCursor } }}
        className="btn btn-secondary h-10 text-sm"
      >
        {label}
      </Link>
    </div>
  );
}
