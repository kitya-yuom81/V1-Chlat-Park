import { ApiException } from "../errors/api-exception.js";

/**
 * Keyset page cursors: the last row's `createdAt` and `id`, base64url-encoded.
 *
 * Keyset paging (rather than `OFFSET`) stays fast on a big table and never
 * skips or repeats a row when new rows arrive between two pages. The cursor is
 * opaque to the client, but it is not trusted: a tampered one is a 400, never
 * a database error.
 *
 * The parking-session list keeps its own copy (Day 5); new lists use this one.
 */

export interface KeysetPosition {
  createdAt: Date;
  id: string;
}

/** A UUID, any version. A cursor's id is checked before it reaches a query. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function encodeKeysetCursor(position: KeysetPosition): string {
  return Buffer.from(`${position.createdAt.toISOString()}|${position.id}`, "utf8").toString(
    "base64url",
  );
}

/** @throws {ApiException} `VALIDATION_FAILED` for a cursor this API did not make. */
export function decodeKeysetCursor(cursor: string): KeysetPosition {
  const [iso, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  const createdAt = new Date(iso ?? "");

  if (!id || !UUID.test(id) || Number.isNaN(createdAt.getTime())) {
    throw new ApiException("VALIDATION_FAILED", undefined, [
      { path: "cursor", code: "invalid_cursor", message: "The page cursor is not valid" },
    ]);
  }

  return { createdAt, id };
}
