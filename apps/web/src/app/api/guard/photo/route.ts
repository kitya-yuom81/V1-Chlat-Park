import { type NextRequest, NextResponse } from "next/server";

import { API_PREFIX } from "@chlat/contracts/prefix";

import { ACCESS_COOKIE } from "@/lib/auth/cookie-options";
import { internalApiUrl } from "@/lib/auth/session";
import { isUuid } from "@/lib/validation/uuid";

/**
 * A registration photo for the guard tablet:
 * `GET /api/guard/photo?registration=…&kind=rider|motorcycle&site=…`.
 *
 * The API serves the photo only with the guard's access token, which lives
 * in an HttpOnly cookie an `<img>` cannot send as a header. This handler
 * reads the cookie on the server, asks the API, and passes the bytes on.
 *
 * The photos are personal data, so the answer is never cached (`no-store`)
 * and never shared: the API checks the guard's site and audits every view.
 * Only the image itself is passed on — nothing about the error, so the
 * handler cannot be used to probe the API.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const params = request.nextUrl.searchParams;
  const registrationId = params.get("registration") ?? "";
  const siteId = params.get("site") ?? "";
  const kind = params.get("kind");
  const token = request.cookies.get(ACCESS_COOKIE)?.value;

  if (
    !token ||
    !isUuid(registrationId) ||
    !isUuid(siteId) ||
    (kind !== "rider" && kind !== "motorcycle")
  ) {
    return new NextResponse(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }

  let answer: Response;
  try {
    answer = await fetch(
      `${internalApiUrl()}${API_PREFIX}/registrations/${registrationId}/photos/${kind}?siteId=${siteId}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
    );
  } catch {
    return new NextResponse(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }

  const type = answer.headers.get("content-type") ?? "";
  if (!answer.ok || !/^image\/(jpeg|png)$/.test(type)) {
    return new NextResponse(null, {
      status: answer.status === 401 ? 401 : 404,
      headers: { "Cache-Control": "no-store" },
    });
  }

  return new NextResponse(answer.body, {
    status: 200,
    headers: {
      "Content-Type": type,
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
