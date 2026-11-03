import { SetMetadata } from "@nestjs/common";

/** The metadata key the permission guard looks for. */
export const IS_SELF_SCOPED_KEY = "chlat:isSelfScoped";

/**
 * Marks a route as **self-scoped**: any signed-in actor may call it, because
 * it only ever reads or changes the caller's *own* data (`GET /auth/me`,
 * `POST /auth/logout`).
 *
 * It mirrors `selfScoped: true` on the route in `@chlat/contracts`. It is not a
 * loophole in deny-by-default: the actor must still be authenticated, and the
 * handler must still only touch `actor.userId`'s own rows.
 */
export const SelfScoped = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_SELF_SCOPED_KEY, true);
