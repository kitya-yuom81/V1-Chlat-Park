import { type NextRequest, NextResponse } from "next/server";

import { API_PREFIX } from "@chlat/contracts/prefix";

import { ACCESS_COOKIE } from "@/lib/auth/cookie-options";
import { internalApiUrl } from "@/lib/auth/session";
import { isUuid } from "@/lib/validation/uuid";

/**
 * A member uploads a photo: `POST /api/rider/photo?kind=me` (their face) or
 * `?kind=motorcycle&registration=…` (the motorcycle), with the image in the
 * `photo` field.
 *
 * The API needs the member's access token, which lives in an HttpOnly cookie
 * the page's JavaScript cannot read; this handler adds it and passes the
 * image on. The page shrinks the photo to a JPEG first, so it is small; the
 * API checks the bytes (JPEG or PNG only, at most 5 MB) and stores it
 * privately. Only `{ ok, code }` comes back — never the API's details.
 */
const MAX_BYTES = 5 * 1024 * 1024;

export async function POST(request: NextRequest): Promise<NextResponse> {
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  const kind = request.nextUrl.searchParams.get("kind");
  const registrationId = request.nextUrl.searchParams.get("registration") ?? "";
  const noStore = { "Cache-Control": "no-store" };

  if (!token) {
    return NextResponse.json(
      { ok: false, code: "AUTH_SIGNED_OUT" },
      { status: 401, headers: noStore },
    );
  }
  if (kind !== "me" && !(kind === "motorcycle" && isUuid(registrationId))) {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_FAILED" },
      { status: 400, headers: noStore },
    );
  }

  let photo: FormDataEntryValue | null;
  try {
    photo = (await request.formData()).get("photo");
  } catch {
    photo = null;
  }
  if (!(photo instanceof Blob) || photo.size === 0) {
    return NextResponse.json(
      { ok: false, code: "UPLOAD_INVALID_IMAGE" },
      { status: 400, headers: noStore },
    );
  }
  if (photo.size > MAX_BYTES) {
    return NextResponse.json(
      { ok: false, code: "SEC_REQUEST_TOO_LARGE" },
      { status: 413, headers: noStore },
    );
  }

  const form = new FormData();
  form.append("photo", photo, "photo.jpg");
  const path =
    kind === "me" ? "/members/me/photo" : `/members/me/registrations/${registrationId}/photo`;

  try {
    const answer = await fetch(`${internalApiUrl()}${API_PREFIX}${path}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      cache: "no-store",
    });
    if (answer.ok) return NextResponse.json({ ok: true }, { headers: noStore });
    const payload = (await answer.json().catch(() => null)) as { error?: { code?: string } } | null;
    const code =
      answer.status === 401 ? "AUTH_SIGNED_OUT" : (payload?.error?.code ?? "UNKNOWN_ERROR");
    return NextResponse.json({ ok: false, code }, { status: answer.status, headers: noStore });
  } catch {
    return NextResponse.json(
      { ok: false, code: "SERVICE_UNAVAILABLE" },
      { status: 503, headers: noStore },
    );
  }
}

/**
 * A member sees their own photo: `GET /api/rider/photo?kind=me` or
 * `?kind=motorcycle&registration=…`. The image is passed through with
 * `private, no-store`, so no shared cache (the campus Wi-Fi) keeps a face.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const token = request.cookies.get(ACCESS_COOKIE)?.value;
  const kind = request.nextUrl.searchParams.get("kind");
  const registrationId = request.nextUrl.searchParams.get("registration") ?? "";
  const noStore = { "Cache-Control": "private, no-store" };
  if (!token) return new NextResponse(null, { status: 401, headers: noStore });
  if (kind !== "me" && !(kind === "motorcycle" && isUuid(registrationId))) {
    return new NextResponse(null, { status: 400, headers: noStore });
  }
  const path =
    kind === "me" ? "/members/me/photo" : `/members/me/registrations/${registrationId}/photo`;
  try {
    const answer = await fetch(`${internalApiUrl()}${API_PREFIX}${path}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!answer.ok) return new NextResponse(null, { status: answer.status, headers: noStore });
    const type = answer.headers.get("content-type") ?? "image/jpeg";
    return new NextResponse(await answer.arrayBuffer(), {
      headers: { ...noStore, "Content-Type": type, "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return new NextResponse(null, { status: 503, headers: noStore });
  }
}
