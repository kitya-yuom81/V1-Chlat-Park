import { Global, Module } from "@nestjs/common";

import { AuthorizationService } from "./authorization.service.js";
import { ScopeResolver } from "./scope-resolver.service.js";

/**
 * Makes the authorization services available everywhere.
 *
 * - `AuthorizationService` — *what* an actor may do (the permission set).
 * - `ScopeResolver` — *where* an actor may do it (the site set).
 *
 * It is global because two kinds of code need the *same* instances: the
 * global guards (registered in `AppModule`) and feature services such as
 * `GET /auth/me` or a list that must be filtered to the actor's sites. One
 * instance means one permission cache, so invalidating it works for both.
 */
@Global()
@Module({
  providers: [AuthorizationService, ScopeResolver],
  exports: [AuthorizationService, ScopeResolver],
})
export class AuthorizationModule {}
