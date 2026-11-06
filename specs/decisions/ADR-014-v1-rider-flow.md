# ADR-014: The V1 Rider Flow — Members, Guests, Rider-Held QR Codes

**Status:** Accepted
**Date:** 2026-10-30 (updated 2026-10-31: Figma fields, remembered-device sign-in, Guard ID)
**Deciders:** Product owner (kitya)
**Supersedes, in part:** ADR-004 (session activation), ADR-008 (entry QR direction), ADR-005 (payment
method for the MVP), ADR-010 §7–§9 (guest-to-account linking)
**Keeps:** ADR-001, 002, 003, 006, 007, 009, 011, 012, 013 unchanged

---

## Context

The specs written before 30 October describe one flow: the **guard** types the plate, an entry QR
appears **on the guard's tablet**, the **rider** scans it to receive an e-ticket, and the guard
records cash at the exit. Days 4–6 implemented the first half of that flow.

The product owner's V1 flow — the one the Figma prototypes were designed for — is different in
three ways:

1. **There are two kinds of rider.** A **member** registers once (phone, full name, university,
   student ID, motorcycle plate, brand, model, colour and photo) and is verified in person by a
   guard. There is no password and no PIN. A **guest** parks without an account.
2. **The QR code is held by the rider and scanned by the guard**, at entry and at exit — never the
   other way round. A member shows their **SmartPass** QR; a guest shows a temporary **entry
   QR**; at the exit, both show a single-use **exit pass**.
3. **The rider pays before leaving, by KHQR**, from the member dashboard or a wall QR. The backend
   confirms the payment and only then issues the exit pass. The guard checks `PAID` and approves.

The guard works on a tablet with three separate workflows — **registration verification, entry,
exit** — at a location chosen from the sites an administrator assigned (already built on Day 5).

## Decision

### 1. Two rider kinds

| | Member | Guest |
|---|---|---|
| Account | `users.role = 'user'`, `scopeKind = 'self'` | none |
| Sign-in | **phone number once, at registration**; the browser stays signed in | none |
| Identity proof | in person: a guard verifies the registration QR | none |
| Motorcycle | registered once, permanent, shareable | typed per visit |
| Entry credential | **SmartPass** (fixed until the member changes it) | **guest entry QR** (single use) |
| Session credential | the member's sign-in | a **guest session credential** (secret, in the browser) + a **recovery code** |

**Members type their phone number once, when they register, and the browser remembers them.**
There is no password, no PIN and no sign-in screen for members in the MVP (product owner,
30 Oct). Registration returns the Day 4 session tokens, and the member's refresh token is long-lived
and rotates on use, so the browser stays signed in for as long as it is used: a member's session
**slides** — every refresh moves its end to 30 days from now — while a staff session keeps its
original end (Day 9, `TokenService.refreshedExpiry`). Typing a phone number
alone **never** signs anybody in: a phone number is not a secret, so it is only the member's
identifier, never their credential.

**A new phone or a cleared browser** signs in again **in person**: the member opens "Sign in on this
phone", types their phone number, and the page shows a one-time **device QR** (ADR-008 rules). A
guard scans it at any site they are assigned to, checks the member against their verified profile
and photo, and approves; only then does that browser receive session tokens. The member's other
sessions can be revoked at the same time (lost phone).

How it is built (Day 9): the device QR lives 10 minutes. The new phone also gets a **poll token**
it never shows; only the poll token collects the session, exactly once, within 2 minutes of the
approval. Starting a link answers the same way for any phone number (a link is always created; for
a number that is not a member it has no user and can never be approved), so the route cannot be
used to find out who is a member. Both secrets are stored as SHA-256. Registration, a password
sign-in and an approved phone all open the session through one method,
`AuthService.startSession`, and each writes the same `auth.login` audit row; its `via` says how
(`email`, `guardId`, `registration` or `device_link`).

**Passkeys (Face ID / fingerprint) are moved after the MVP**; they can later replace the guard step
for a new phone.

Staff (owners, admins) keep email and password sign-in (Day 4). **Guards** sign in on the tablet
with their **Guard ID** (`GRD-0194`, `security_guards.guardCode`) and a password. A name is never
a sign-in name, because two guards can share a name.

### 2. Member registration

1. The rider enters their phone number, a profile (full name, university, student ID) and a
   motorcycle (plate, brand, model, colour, photo) — the Figma onboarding steps in that order. The
   Figma "Create passkey" step is skipped in the MVP. A phone number that is already registered
   cannot register again; that member uses "Sign in on this phone" instead.
2. The API creates the **rider–motorcycle authorization** in status `PENDING` and returns a
   **one-time registration QR** (an opaque token, ADR-008 rules: 256 bits, only the SHA-256
   stored, single use, expires).
3. A guard scans it at any site they are assigned to, compares the rider and the physical
   motorcycle with the photos, completes the checklist and **approves** or **rejects** (a reason is
   required to reject). The decision records the guard and the site.
4. On approval the member's SmartPass works at every site. A member's account is not tied to one
   site.

How it is built (Day 10): the guard's list shows `PENDING` requests oldest first (the member who
waited longest is on top) and searches by name or plate. Approval also needs **both photos** (the
member's and the motorcycle's): the checks compare the person and the bike with them, so a
request without them is refused with the missing photo named. A decision only applies to a request
that is **still** `PENDING`, so two guards cannot both decide (`REGISTRATION_ALREADY_REVIEWED`),
and it uses up the registration QR. Photos are served only through
`GET /registrations/{id}/photos/{rider|motorcycle}` to a guard at one of their sites, with
`Cache-Control: private, no-store`, and every view is written to the audit log.

**Shared motorcycles.** A plate is one motorcycle (`motorcycles.plate_id_normalized` is unique). A
sibling registers their own account and asks to ride an existing motorcycle; that creates a second
authorization for the same motorcycle, verified separately by a guard. Each rider has their own
SmartPass and verification. In the guard's request list the first rider is **Primary** and a
sibling is **Additional**; a motorcycle has at most one live primary rider.

### 3. SmartPass (member entry)

The SmartPass is the member's **own QR code, and it stays the same** until the member taps
**"Change QR"** in their account (product owner, 30 Oct). It must be shown again every time the
member opens it, so it cannot be a stored-only-as-a-hash token; it is a **signed value the server
recomputes**:

```
SP1.<authorizationId>.<version>.<mac>
mac = HMAC-SHA256(SMARTPASS_SECRET, "SP1." + authorizationId + "." + version), base64url,
      first 32 characters (192 bits)
```

`version` lives on the authorization (`motorcycle_riders.smartPassVersion`). "Change QR" adds 1 to
it, so every older QR stops working at once. Nothing secret is stored: a database leak does not
reveal any member's SmartPass.

A scan succeeds only for an **approved** authorization whose rider account is active and whose
motorcycle has no open session at that site (PARK-008, Day 6). A valid scan **creates the session
directly in `ACTIVE`** with `entryAt = now`, the guard and the site — there is no confirmation
button (product owner, §5B). Because the QR does not change by itself, a screenshot keeps working
until the member changes it, so **the guard always compares the motorcycle** with the name, plate,
model and colour the tablet shows; a mismatch is refused (the "information mismatch" error).

How the entry scan answers (Day 10), first failing check wins: not signed by this server →
`SCAN_QR_INVALID`; replaced by "Change QR" → `SCAN_QR_EXPIRED`; still pending →
`SCAN_MOTORCYCLE_NOT_VERIFIED`; rejected, revoked, or the rider's account not active →
`SCAN_RIDER_NOT_AUTHORIZED`; the motorcycle already has an open session **at any site** (one bike
is in one place), or its plate has an open typed-in session at this site →
`SCAN_ALREADY_CHECKED_IN`. Two scans of the same bike at the same moment cannot both open a session
(advisory locks on the site + plate and on the motorcycle). The audit row names the method and the
authorization, never the QR. Until Day 11 any QR that is not `SP1.…` is refused at the entry scan.

### 4. Guest entry

1. The guest opens the website (from the poster QR at the entrance, which names the site) and types
   the plate.
2. The API creates the session in `PENDING_CLAIM` — read as **"waiting for the guard's check-in"**
   — and returns two secrets once: the **entry QR** token (single use, short expiry, stored as
   `entry_claims`) and the **guest session credential** (stored as the session's `tickets` row,
   `tokenHash` + `publicReference`). The browser keeps the credential.
3. The guard scans the entry QR, compares the plate and the motorcycle, and confirms. The session
   becomes `ACTIVE` and the fee clock starts (`entryAt = now`).
4. To pay, the guest opens the wall QR or the dashboard link; the browser presents the credential.
   The short `publicReference` (`7K3M-9QX4`) is for reading aloud and recovery with a guard — it
   never authorizes a payment or an exit alone (TICKET-003 still holds). It is also the guest's
   **recovery code** (Figma "Recover exit pass"): with the plate, a guard can help a guest who lost
   the browser credential.

How it is built (Day 11):

* **Entry QR: 15 minutes**, long enough to walk from the poster to the gate. A guest whose QR ran
  out asks for a new one on their page (`/guest/entries/qr`); the old one stops working.
* **The scan changes nothing.** It shows the guard the plate the guest typed. A QR for another site
  is refused (`SCAN_QR_INVALID`). The guard then confirms with `plateMatches: true`; that uses up
  the QR, sets `ACTIVE` and `entryAt`, and records the guard. Two guards confirming at once cannot
  both win.
* **One open session per plate per site** still holds. A guest who gave up before check-in (their
  QR expired, never scanned) does not block the plate: a new guest entry for that plate cancels the
  abandoned one and its old credential stops working. Anything else open refuses the new entry,
  without naming the other session (the route is public).
* **Recovery** (`/guest/recover`) needs the site, the plate **and** the recovery code, works only
  for an open session, issues a new credential (the old one stops working), and is limited to 5
  tries per IP per 15 minutes. Every mismatch is the same `GUEST_CREDENTIAL_INVALID`.
* **Rate limits per IP per 15 minutes:** guest entry 20, guest page 600, recovery 5.
* **The guest's page** shows the fee so far once checked in, from the same fee calculator Day 12
  charges with (`modules/pricing/fee-calculator.ts`, ADR-012).
* **The poster and wall pages** read `GET /public/sites/{siteCode}`: the site's name, currency,
  status and a one-line price ("2,000 KHR per visit") — nothing else about the site is public.

### 5. Payment and exit

1. The rider asks for the fee; the API computes it from the session's **frozen** pricing policy
   (SESSION-013) and `entryAt` → now.
2. The rider pays by **KHQR** through a **payment provider adapter**. For the MVP the provider is
   a built-in **test bank** that behaves like the real one: it creates a payment intent
   (`PENDING`), and a separate confirmation step marks it `PAID`. The real provider (Bakong / a
   bank's KHQR gateway) replaces the adapter later; nothing else changes.
3. Only after `PAID` does the API issue an **exit pass**: an opaque single-use token (ADR-008
   rules) with a short expiry, stored as `exit_passes`.
4. The guard scans the exit pass; the screen shows the rider or guest, the motorcycle, the
   duration, the fee and the payment status. The guard checks the motorcycle and taps
   **Approve exit**: in one transaction the session goes `ACTIVE → EXIT_PENDING → COMPLETED`, the
   fee snapshot is written (SESSION-014), and the pass is consumed. A second scan of the same pass
   is refused.
5. Unpaid, invalid or suspicious cases go to **manual review** instead of an approval.
6. Every refusal the guard can see has its own error code, one per Figma security state: invalid
   QR, expired QR, already checked in, already checked out, motorcycle not verified, unpaid fee,
   motorcycle information mismatch, rider authorization failed, lost exit pass, network error.

How it is built (Day 12):

* **One fee calculation** (`modules/pricing/fee-calculator.ts`, ADR-012) serves the preview, the
  KHQR amount and the snapshot. Minutes are rounded down, in the rider's favour.
* **KHQR intent: 15 minutes.** Asking again while it is pending returns the same intent (the
  amount is fixed when it is made). After 15 minutes it is marked `FAILED` and a new one is made;
  a `FAILED` payment can always be retried. A session has at most one `PAID` payment (the
  `payments_one_paid_per_session` index).
* **The test bank** (`POST /payments/test-bank/{paymentId}/confirm`, `PAYMENT_PROVIDER=test-bank`)
  plays the bank's callback: `PAID` or `FAILED`. The same result twice changes nothing; changing a
  settled payment is refused. It answers **404 in production** — a deployed demo must therefore
  run with `NODE_ENV` other than `production` until the real provider exists.
* **Exit pass: 15 minutes**, only after `PAID` (a fee of 0 records an `EXEMPT` payment instead).
  Asking again issues a new pass; the old one then scans as `SCAN_EXIT_PASS_LOST`. The fee written
  at exit is the **amount paid**, so a rider who leaves within the pass's 15 minutes is never
  charged for the walk to the gate.
* **The exit scan changes nothing**; a pass for another site is refused. **The approval** uses up
  the pass, moves the session to `COMPLETED` with `exitAt`, the fee snapshot and the guard, and
  writes the audit row — in one transaction; a second approval gets `SCAN_ALREADY_CHECKED_OUT`.
* **The wall payment** needs no route of its own: a member pays from the browser they are signed
  in on, a guest with their credential (or after `/guest/recover`).
* **Not built in the MVP:** the manual-review routes (`/parking-sessions/{id}/review`) and the
  `Idempotency-Key` header. A motorcycle that does not match is simply not approved, and the
  natural idempotency above (same intent, one approval) covers double taps.

### 6. Permissions

| New permission | Scope | Granted to |
|---|---|---|
| `site.riders.verify` | site — the site where the guard verifies | guard, owner, super admin |
| `account.profile.manage` | self | user (member) |
| `account.motorcycles.manage` | self | user (member) |
| `account.sessions.read` | self | user (member) |
| `account.payments.create` | self | user (member) |

Guest routes are **public** and authenticated by the guest session credential, like the claim
route was. Each one is added to the public allowlist with a rate limit.

### 7. What the earlier specs said that no longer holds

| Earlier rule | Now |
|---|---|
| The guard types the plate and the entry QR is shown on the guard's screen (ADR-008, `entry-qr-claim`) | The guest types the plate; the entry QR is on the guest's phone and the guard scans it |
| The session activates when the rider claims the QR (ADR-004) | A member session starts `ACTIVE` at the SmartPass scan; a guest session activates at the guard's check-in |
| The guard records cash at the exit (ADR-005, MVP) | The rider pays by KHQR (test bank in the MVP) before the exit pass exists |
| A guest ticket is linked to an account later with the ticket token (ADR-010 §7–§9) | Not in V1: members register up front; a guest's session stays a guest session |

Days 4–6 code is kept: sign-in, the site lock, the plate rules, the session state machine, the
opaque tokens and the duplicate-plate lock all apply unchanged. The guard's "type a plate"
endpoint (`POST /parking-sessions`) becomes the **fallback** for a rider with no phone.

### 8. The API (Day 8)

The contract lives in `packages/contracts` and is published in Scalar (`/api/v1/docs`).

| Area | Routes | Who |
|---|---|---|
| Member sign-up and sign-in | `POST /members/register`, `POST /members/device-link`, `POST /members/device-link/poll` | public, rate-limited |
| Member self-service | `/members/me` (dashboard, profile, photo, motorcycles, registration QR, SmartPass, sessions, fee, pay, payment status, exit pass) | the member (`account.*`) |
| Identity checks | `/registrations` (list, scan, read, photos, approve, reject), `/guard/device-links` (scan, approve) | guard, owner (`site.riders.verify`) |
| The gate | `POST /gate/entry/scan`, `POST /gate/entry/guest/{sessionId}/confirm`, `POST /gate/exit/scan`, `POST /gate/exit/{sessionId}/approve` | guard (`site.sessions.create`, `site.ticket.verify`, `site.exit.complete`) |
| Guests | `/guest` (entries, session, new entry QR, recover, fee, pay, payment status, exit pass) | public, guest credential in the body, rate-limited |
| Public | `GET /public/sites/{siteCode}`, `POST /payments/test-bank/{paymentId}/confirm` | public |

The wall QR at the exit opens the payment page; it needs no route of its own: a member pays with
their signed-in browser, a guest with their credential, and a guest who lost it uses
`/guest/recover`.

The guard tablet's security states map to error codes:

| Tablet state | Code |
|---|---|
| Invalid QR | `SCAN_QR_INVALID` |
| Expired QR | `SCAN_QR_EXPIRED` |
| Already checked in | `SCAN_ALREADY_CHECKED_IN` |
| Already checked out | `SCAN_ALREADY_CHECKED_OUT` |
| Motorcycle not verified | `SCAN_MOTORCYCLE_NOT_VERIFIED` |
| Unpaid parking fee | `SCAN_UNPAID_FEE` |
| Motorcycle information mismatch | `SCAN_MOTORCYCLE_MISMATCH` |
| Rider authorization failed | `SCAN_RIDER_NOT_AUTHORIZED` |
| Lost exit pass | `SCAN_EXIT_PASS_LOST` |
| Network connection error | `SERVICE_UNAVAILABLE`, or no answer at all |

## New data (schema part 3)

| Table | Holds |
|---|---|
| `rider_profiles` | per member: full name, university, student ID?, phone verified time, photo key (the phone itself is `users.phone`) |
| `motorcycles` | plate (original, normalized **unique**, digest), brand, model, colour, photo key |
| `motorcycle_riders` | the authorization: rider ↔ motorcycle, role `PRIMARY / ADDITIONAL`, status `PENDING / APPROVED / REJECTED / REVOKED`, the registration QR hash and expiry, the verifying guard, site, time, reason |
| `exit_passes` | session, token hash (unique), expiry, used time and guard, issuing payment |
| `users` (unchanged) | a member has `phone` and no `passwordHash` |
| `security_guards` (changed) | `guardCode` (the Guard ID, unique) |
| `parking_sessions` (changed) | `riderUserId?`, `motorcycleId?`, `entryMethod` (`SMARTPASS / GUEST_QR / GUARD_MANUAL`) |
| `payments` (changed) | method `KHQR` added; `provider` (`test-bank` in the MVP); `(provider, providerReference)` unique |
| `tickets` (unchanged) | the guest credential (`tokenHash`) and recovery code (`publicReference`) |

Migration: `<timestamp>_v1_riders` (`specs/data/migrations.md` §11.4, with its rollback).

Two small additive migrations follow:

* **Day 9** (`v1_device_links`): `device_links` — the new-phone sign-in: member, device-QR hash,
  poll-token hash, expiry, the approving guard and site, and when the session was collected.
  The same migration adds `motorcycle_riders.smartPassVersion` (int, default 1) and
  `smartPassIssuedAt`, so Day 10 needs no migration of its own — Day 10 only uses them.

New environment variables, each added on the day its feature is built: `UPLOAD_DIR` (Day 9;
photos, local disk in development, object storage later), `SMARTPASS_SECRET` (Day 10, ≥ 32
characters) and `PAYMENT_PROVIDER` (Day 12, `test-bank`).

### The guard tablet (Day 16)

The Figma guard prototype became the real tablet pages under `/[locale]/guard`: sign-in with the
Guard ID, the dashboard (`GET /gate/today?siteId=` — entries and exits today in the site's time
zone, motorcycles inside now, guests waiting, registrations waiting, the latest activity), the
location switch (only the sites `GET /auth/me/sites` lists), Registration Requests and
Verification (photos through `/api/guard/photo`, never a public address), and one scanner for
entry, exit, a registration QR and a member's new phone. Guests have no buttons of their own:
their QR goes through Entry and Exit, and the API says it is a guest.

The tablet reads QR codes with the camera (`html5-qrcode`, already in the catalogue; the
browser's own reader where it has one) and always offers "type the code" for a tablet without a
camera. Every refused scan is one of the `SCAN_*` security states, shown with what to do; nothing
changes when a scan is refused. The prototype's theme is kept (colours, type, shapes); its demo
pieces (simulated scan, storyboard, sample data, campus photo) are gone.

### The rider pages (Day 17)

The Figma rider prototype became the real phone pages, same theme: the gate poster
`/[locale]/p/[siteCode]` (register, continue as guest, sign in on this phone), the member join
steps `/join` (phone, details, own or shared motorcycle) and then the new registration's page
(two photos and the registration QR), `/signin` (a QR the guard scans; the phone moves on by
itself), and the member pages under `/me` (home, SmartPass with "Change QR", parking, KHQR pay,
exit pass, history, profile). Guests use `/guest/start`, `/guest`, `/guest/pay`, `/guest/exit`
and `/guest/recover` (plate + recovery code; the old phone stops working). `/pay` is the
payment wall for anyone who arrives there.

Tokens and the guest credential stay in HttpOnly cookies (`chlat_guest`, `chlat_guest_qr`); the
browser only ever sees the QR values it must show. Photos go through `/api/rider/photo` and are
never public. The test bank buttons appear only when the API says the provider is `test-bank`.
The old ticket/claim page is removed.

### One QR for entry and exit, and pay by plate (Day 19)

The separate 15-minute exit pass on the phone is gone. At the exit the guard scans the **same QR as
at the entry**:

- a member's **SmartPass**, which lasts until the member taps "Change QR" (the old one is then
  refused at both gates);
- a guest's **QR**, which lasts from check-in until check-out, and moves to the new phone after a
  recovery (the old phone's QR is refused).

The exit scan is refused while the fee is unpaid. When it is paid, the server records the exit pass
itself (`exit_passes` still holds the payment, the guard and the time), and the guard approves as
before. Because a long-lived QR can be screenshotted, the guard tablet now shows the **member's
registered photo** on Entry, Exit and New phone, and the guard compares the face.

A "Pay here" poster on the wall opens `/pay?site=…`: the rider types the plate, sees the fee (no name,
no phone) and pays by KHQR (`/pay-by-plate/lookup|pay|status`, public, rate-limited). Paying only
settles the fee; leaving still needs the rider's own QR and the guard.

## Consequences

### Positive

* The rider never has to read anything off the guard's screen; the guard's scanner does the work.
* Members pass through with one scan; guests need no account; both pay before reaching the gate,
  so the exit is a scan and a look.
* A member types nothing but a phone number, once; the browser remembers them.
* The payment provider is behind one adapter, so the bank integration is a contained change.

### Negative

* More moving parts: SmartPass codes, an exit pass, a payment adapter. Each is small and
  tested on its own, but the MVP grows by roughly two weeks of part-time work.
* Real KHQR needs a merchant account with Bakong or a bank before go-live — a business
  dependency, not a code one.
* Photos of riders are personal data: they are stored privately, served only to a guard verifying
  that rider, and fall under the retention rules of ADR-009.
* A new phone needs a guard, so a member who changes phones must stop at a gate once. Passkeys,
  after the MVP, can remove that step.
* A stolen, unlocked phone carries the member's session; a guard (or the member from another
  signed-in browser) can revoke it.
