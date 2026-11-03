import { SetMetadata } from "@nestjs/common";

/** The metadata key the `@Public()` decorator writes. */
export const IS_PUBLIC_KEY = "chlat:isPublic";

/**
 * Mark a route as public.
 *
 * A public route skips authentication **and** the permission check. It is the
 * only way to opt out of the deny-by-default rule, and it is deliberately
 * loud: every `@Public()` route must appear on the reviewed allowlist in
 * `@chlat/contracts` (`PUBLIC_ROUTE_ALLOWLIST`), and the route-audit test
 * fails the build when it does not.
 *
 * The public surface is the allowlist itself. In short:
 *
 * | Route | Why |
 * |---|---|
 * | `POST /auth/login`, `POST /auth/refresh` | There is no session yet, or it has expired. |
 * | `GET /health/live`, `GET /health/ready` | Probes. |
 * | `POST /members/register`, `/members/device-link*` | A member has no account yet, or a new phone. |
 * | `POST /guest/*` | A guest has no account; the guest credential in the body is the proof. |
 * | `GET /public/sites/{siteCode}` | The poster page: site name and price only. |
 * | `POST /payments/test-bank/{paymentId}/confirm` | The test bank; 404 in production. |
 *
 * Every public route with a body has its own rate-limit bucket.
 */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC_KEY, true);
