# Authentication — Design

**Status:** In progress
**Requirement IDs:** AUTH-001 … AUTH-014

---

## 1. Architecture

```
apps/web (Next.js)                      apps/api (NestJS)
─────────────────────                   ───────────────────────────────────────────
Login form ──POST /auth/login──────────▶ AuthController.login
                                        ├─ UsersService.findByEmail
                                        ├─ Argon2.verify(hash, password)
                                        ├─ TokenService.issueAccessToken(user)
                                        ├─ TokenService.issueRefreshToken(user)  → hashed in DB
                                        ├─ AuditModule.write('auth.login')
                                        └─ Set-Cookie: access_token, refresh_token (HttpOnly, Secure, SameSite=Lax)

Server component ──GET /auth/me────────▶ AuthController.me
                                        └─ JwtAuthGuard → AuthorizationService.effectivePermissions(actor)
                                           → returns { user, role, scopeKind, siteScope, permissions }

API client ──401 AUTH_TOKEN_EXPIRED────▶ interceptor → POST /auth/refresh (rotating)
                                        └─ new tokens; old refresh token invalidated

Logout ─────────POST /auth/logout──────▶ revoke refresh token, clear cookies, audit
```

**Token strategy**

| Token | Storage (client) | Storage (server) | Lifetime | Transport |
|---|---|---|---|---|
| Access token | HTTP-only cookie `chlat_at` | not stored (stateless JWT) | 15 min | Cookie |
| Refresh token | HTTP-only cookie `chlat_rt` | `refresh_tokens` table, hashed | 7 d (role-capped) | Cookie |
| CSRF token | non-HTTP-only cookie `chlat_csrf` + `X-CSRF-Token` header | bound to the session id in the token payload | session lifetime | Header |

The access token is a JWT signed with `JWT_ACCESS_SECRET` (HS256 or EdDSA, decided at
implementation; the payload is symmetric-signed to allow stateless verification):

```json
{
  "sub": "<user id>",
  "role": "guard",
  "scopeKind": "assigned",
  "sid": "<session id>",
  "av": 7,
  "iat": 1758432000,
  "exp": 1758432900,
  "iss": "chlat-park",
  "aud": "chlat-park-api"
}
```

`av` is the actor's `authzVersion` at issue time. The API compares it against the current
`authzVersion` on each request; a mismatch invalidates the token (belt and braces alongside the
`authzVersion` cache key). The `scopeKind` in the payload is the **coarse** layer only — the
authoritative scope is always re-resolved from the database.

## 2. Data model

```prisma
model User {
  id            String    @id @default(uuid()) @db.Uuid
  email         String?   @unique
  phone         String?   @unique
  passwordHash  String?
  displayName   String?
  role          UserRole  @default(user)
  status        UserStatus @default(active)
  scopeKind     ScopeKind @default(self)
  authzVersion  Int       @default(1)
  lastLoginAt   DateTime?
  passwordChangedAt DateTime?
  createdAt     DateTime  @default(now()) @db.Timestamptz(3)
  updatedAt     DateTime  @updatedAt @db.Timestamptz(3)
  refreshTokens RefreshToken[]
}

model RefreshToken {
  id         String   @id @default(uuid()) @db.Uuid
  userId     String   @db.Uuid
  tokenHash  String   @unique
  familyId   String   @db.Uuid   // all tokens descended from one login
  issuedAt   DateTime @default(now()) @db.Timestamptz(3)
  expiresAt  DateTime @db.Timestamptz(3)
  revokedAt  DateTime? @db.Timestamptz(3)
  revokedReason String?
  userAgent  String?
  ip         String?
  @@index([userId])
  @@index([familyId])
}
```

`familyId` implements refresh-token rotation with reuse detection: presenting an already-rotated
token revokes the entire family and forces a new login.

## 3. State transitions

### 3.1 Session (refresh-token family)

```
   login
     │
     ▼
  ACTIVE ──refresh (rotates)──▶ ACTIVE (new token, old revoked)
     │
     ├── logout ──────────────▶ REVOKED (reason: logout)
     ├── password changed ────▶ REVOKED (reason: password_change)
     ├── user suspended ──────▶ REVOKED (reason: account_suspended)
     ├── replay detected ──────▶ REVOKED (family revoked, reason: reuse_detected)
     └── expiry ──────────────▶ EXPIRED
```

| From | Event | To | Preconditions |
|---|---|---|---|
| — | login | ACTIVE | user exists, status = active, password verifies |
| ACTIVE | refresh | ACTIVE | token exists, not revoked, not expired, family not revoked |
| ACTIVE | logout / password change / suspension / reuse | REVOKED | — |
| ACTIVE | now > expiresAt | EXPIRED | — |

### 3.2 User status

```
  pending ──first-login/activation──▶ active ──suspend──▶ suspended ──reinstate──▶ active
```

`pending` accounts cannot log in. `suspended` accounts keep all their data and audit history.

## 4. Failure handling

| Failure | Response | Handling |
|---|---|---|
| Unknown email | 401 `AUTH_INVALID_CREDENTIALS` | Constant-time dummy Argon2 verify so the timing does not reveal existence |
| Wrong password | 401 `AUTH_INVALID_CREDENTIALS` | Increment the per-email failure counter |
| Suspended user | 403 `AUTH_ACCOUNT_SUSPENDED` | Revoke the token family |
| Expired access token | 401 `AUTH_TOKEN_EXPIRED` | The web app refreshes transparently and retries once |
| Invalid/tampered token | 401 `AUTH_TOKEN_INVALID` | The web app clears the session and shows the login screen |
| Replayed refresh token | 401 `AUTH_REFRESH_REPLAYED` | Revoke the family; force re-login |
| CSRF mismatch | 403 `AUTH_CSRF_INVALID` | Audit as a security event |
| Rate limit exceeded | 429 with `Retry-After` | Audit a `security.rate_limited` row (sampled) |
| `authzVersion` mismatch | 401 `AUTH_TOKEN_STALE` | Force a refresh so the new token carries the new version |
| Database unavailable | 503 `SERVICE_UNAVAILABLE` | Never fall back to a permissive mode |

**Never** does the API return a different status code for "no such user" and "wrong password". The
only exception is `AUTH_ACCOUNT_SUSPENDED`, which is returned **only after** the password verifies
— otherwise it leaks account existence to an unauthenticated attacker.

## 5. Security considerations

| Threat | Control |
|---|---|
| Credential stuffing | Rate limit per IP and per email; uniform error message; constant-time comparison |
| Password reuse across services | Argon2id with a per-password salt; no password reuse enforcement in the MVP (deferred) |
| Session fixation | A fresh session id is issued on every login; the old session is invalidated |
| Refresh-token theft (XSS) | HTTP-only cookies; the access token is not readable by JavaScript; the CSRF token is the only script-readable value |
| Refresh-token replay | Rotation + family revocation |
| CSRF | Double-submit token bound to the session id; `SameSite=Lax`; the origin is checked on cookie-authenticated mutations |
| XSS token theft | `Content-Security-Policy` without `unsafe-inline`; no `dangerouslySetInnerHTML` for user data |
| Stale privilege | `authzVersion` in the token plus the DB-backed fine-grained check on every request |
| Log leakage | `password`, `passwordHash`, `authorization`, `cookie`, `set-cookie` and any `*_hash` are redacted by the logger interceptor |
| Timing attacks | Dummy Argon2 verification for unknown emails |
| Session length | Role-capped lifetimes; the server enforces the cap regardless of the client request |
| Account enumeration | Uniform `AUTH_INVALID_CREDENTIALS`; no email in the error payload |

**Cookies**

```
Set-Cookie: chlat_at=<jwt>; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=900
Set-Cookie: chlat_rt=<opaque>; HttpOnly; Secure; SameSite=Lax; Path=/api/v1/auth; Max-Age=...
Set-Cookie: chlat_csrf=<opaque>; Secure; SameSite=Lax; Path=/
```

`chlat_rt` is scoped to `/api/v1/auth` so it is not attached to every API call.

## 6. Observability

| Event | Where |
|---|---|
| `auth.login` | Audit log (success) |
| `auth.login_failed` | Audit log, with a redacted email hint (e.g. `a***@example.com`) and the failure reason |
| `auth.logout` | Audit log |
| `auth.refresh` | Audit log (optional, sampled to reduce volume) |
| `auth.token_reuse_detected` | Audit log + security alert |
| `security.rate_limited` | Metrics counter + sampled audit row |
| `auth.login_duration_ms` | Metrics histogram, by outcome |

Metrics: `auth_login_total{outcome}`, `auth_refresh_total{outcome}`,
`auth_rate_limited_total{route}`.

## 7. Alternatives considered

| Alternative | Why rejected |
|---|---|
| JWT-only, no refresh token | A 15-minute session with no way to extend it forces guards to re-login mid-shift, and a stolen JWT cannot be revoked. |
| Sessions stored in PostgreSQL only (no JWT) | Simpler revocation, but every request hits the database. A JWT + a DB-backed refresh token is a better balance at pilot scale. |
| Long-lived JWT with no rotation | Cannot revoke a compromised token; violates AUTH-010. |
| Local storage for tokens | Readable by any injected script; defeats the HttpOnly requirement. |
| Argon2id vs bcrypt vs scrypt | Argon2id is the current OWASP first choice and is memory-hard, which raises the cost of GPU cracking. |
| `SameSite=Strict` | Breaks the Telegram deep link return flow and cross-site entry from a QR scan landing page. `Lax` plus an explicit CSRF token is the chosen balance. |

## 8. Implementation notes (MVP, Day 4)

What the code does today, and where it differs from the design above. Each difference is a
deliberate MVP choice, listed so a reviewer does not have to find it in the code.

**Where the code lives**

| Piece | File |
|---|---|
| Routes `login`, `refresh`, `logout`, `me` | `apps/api/src/modules/auth/auth.controller.ts` |
| The rules (AUTH-001…010, 012) | `apps/api/src/modules/auth/auth.service.ts` |
| Argon2id hash / verify / dummy verify | `apps/api/src/modules/auth/password.service.ts` |
| Access JWT, refresh token, rotation, role caps | `apps/api/src/modules/auth/token.service.ts` |
| Sign-in rate limit (per IP, per email) | `apps/api/src/modules/auth/login-rate-limiter.ts` |
| Cookies and the CSRF token | `apps/api/src/common/auth/cookies.ts` |
| Token from Bearer **or** `chlat_at` cookie + CSRF check | `apps/api/src/common/guards/jwt-auth.guard.ts` |
| Account status, `authzVersion`, open session (database) | `apps/api/src/common/guards/active-session.guard.ts` |
| `@SelfScoped()` for `me` and `logout` | `apps/api/src/common/decorators/self-scoped.decorator.ts` |
| Audit writer | `apps/api/src/modules/audit/audit.service.ts` |

**Guard order.** `JwtAuthGuard → PermissionsGuard → ActiveSessionGuard`. The database check
runs last so that the deny-by-default rule (a route with no permission metadata) is decided
without a query, and the e2e suite can prove it without a database. Every *allow* still passes
through all three.

**Differences from the design**

| Design | Code today | Why |
|---|---|---|
| Payload claim `av` | Claim `authzVersion` | The foundation already used that name in `AccessTokenPayload`; renaming it buys nothing. |
| `Secure` on every cookie | `Secure` in production only | Local development runs on plain `http://localhost`, where Safari drops `Secure` cookies. |
| CSRF token "bound to the session id" | `HMAC-SHA256(JWT_REFRESH_SECRET, "csrf:" + sid)` | Bound to the session and checkable without storing anything. `sid` is the refresh-token family id. |
| CSRF check in a separate guard / middleware (T-C2) | Inside `JwtAuthGuard` | The guard already knows whether the token came from a cookie or a Bearer header. |
| Rate-limit guard (T-C3) | `LoginRateLimiter`, in-memory | One API instance in the MVP. Move the counters to Redis or Postgres before running two. |
| `auth.refresh` audit row (optional) | Not written | Optional in §6; a refresh every 15 minutes per guard would flood the log. |
| `GET /auth/me` returns `reauthAt` | Not returned | Re-authentication (AUTH-011, T-B5, T-B6) is not in the MVP: no MVP route is a sensitive action yet. |
| Logout revokes the presented token | Revokes the caller's **whole session** (and the presented token's family, if it is the caller's) | Logging out of a session should end every access token of that session at once, not 15 minutes later. |

**Session caps (AUTH-012).** A refresh never extends a session: the rotated token inherits
the old token's `expiresAt`. Caps: super admin 4 h, owner 8 h, guard 12 h, rider account
`JWT_REFRESH_TTL` (7 d).

**`siteIds` in `GET /auth/me`.** A guard: active assignments at active sites. An owner: the
business's active sites. A super admin: an empty list — `scopeKind = platform` already means
every site.

**How it was verified.** Unit tests in `apps/api/src/modules/auth/auth.test.ts` (Argon2id
parameters, rate limiter, token helpers, CSRF binding). The flows were run against the local
stack with the seeded demo accounts: wrong password and unknown email (same 401), unknown body
key (400), login (3 cookies, no `passwordHash`), `me` by Bearer and by cookie, tampered token
(`AUTH_TOKEN_INVALID`), refresh, replay (`AUTH_REFRESH_REPLAYED`, whole family dead), cookie
logout without / with a wrong / with the right CSRF token (403, 403, 204), access token dead
after logout, 6th attempt for one email (429 + `Retry-After`), `authzVersion` bump
(`AUTH_TOKEN_STALE`), suspension (existing token and refresh both refused, every refresh token
revoked, the suspension only revealed after the right password), and the role caps in
`refresh_tokens`.
