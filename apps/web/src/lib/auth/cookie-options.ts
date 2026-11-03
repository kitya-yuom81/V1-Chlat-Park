/**
 * How the web app keeps the sign-in.
 *
 * The API returns the tokens in the login body as well as in its own
 * cookies. The web app's server keeps them in **its own** HttpOnly cookies,
 * so the browser never sees a token in JavaScript and the admin pages,
 * which call the API from the server, can forward the access token.
 */

/** The access token's cookie. Matches `ACCESS_TOKEN_COOKIE` in `session.ts`. */
export const ACCESS_COOKIE = "chlat_at";

/** The refresh token's cookie. Matches `REFRESH_TOKEN_COOKIE` in `session.ts`. */
export const REFRESH_COOKIE = "chlat_rt";

/**
 * How long the browser keeps the refresh cookie: 30 days, a member's sliding
 * session (ADR-014 §1). The API is the authority on when a refresh token
 * ends — a staff token stops working after its own 7 days whatever the
 * cookie says — so the cookie only has to outlive the longest of them.
 */
export const REFRESH_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** HttpOnly, SameSite=Lax, and Secure outside development. */
export function cookieOptions(maxAgeSeconds: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

/** The tokens `POST /auth/login` and `POST /auth/refresh` return. */
export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

/**
 * A safe place to send the browser after signing in: a path on this site
 * under a locale, never another site (`//evil.example`) and never a URL.
 */
export function safeNextPath(value: unknown, locale: string): string {
  const fallback = `/${locale}/admin`;
  if (typeof value !== "string") return fallback;
  if (!/^\/(en|km)(\/[A-Za-z0-9\-._~/?=&%]*)?$/.test(value)) return fallback;
  if (value.startsWith("//") || value.includes("\\")) return fallback;
  return value;
}
