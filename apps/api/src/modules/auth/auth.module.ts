import { Module } from "@nestjs/common";

import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { LoginRateLimiter } from "./login-rate-limiter.js";
import { PasswordService } from "./password.service.js";
import { TokenService } from "./token.service.js";

/**
 * Staff authentication: sign-in, refresh, sign-out, "who am I".
 *
 * `PrismaService`, `AuditService`, `AuthorizationService` and `JwtService`
 * come from global modules registered in `AppModule`.
 *
 * `PasswordService` and `TokenService` are exported because later features
 * need them: the admin console creates staff accounts (hash a password) and
 * suspends them (revoke every session). `AuthService` is exported for
 * `AuthService.startSession`: a member's registration and a guard-approved
 * new phone sign the browser in through it (ADR-014 §1).
 */
@Module({
  controllers: [AuthController],
  providers: [AuthService, PasswordService, TokenService, LoginRateLimiter],
  exports: [AuthService, PasswordService, TokenService],
})
export class AuthModule {}
