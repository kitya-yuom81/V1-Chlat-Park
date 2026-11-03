import { Module } from "@nestjs/common";
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from "@nestjs/core";
import { JwtModule } from "@nestjs/jwt";
import { ThrottlerModule } from "@nestjs/throttler";

import { getEnv } from "./config/env.js";
import { AuthorizationModule } from "./common/authorization/authorization.module.js";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter.js";
import { ActiveSessionGuard } from "./common/guards/active-session.guard.js";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard.js";
import { PermissionsGuard } from "./common/guards/permissions.guard.js";
import { SiteScopeGuard } from "./common/guards/site-scope.guard.js";
import { TransformInterceptor } from "./common/interceptors/transform.interceptor.js";
import { AdminModule } from "./modules/admin/admin.module.js";
import { AuditModule } from "./modules/audit/audit.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { GateModule } from "./modules/gate/gate.module.js";
import { GuestsModule } from "./modules/guests/guests.module.js";
import { HealthModule } from "./modules/health/health.module.js";
import { MembersModule } from "./modules/members/members.module.js";
import { ParkingSessionsModule } from "./modules/parking-sessions/parking-sessions.module.js";
import { PaymentsModule } from "./modules/payments/payments.module.js";
import { PlatesModule } from "./modules/plates/plates.module.js";
import { PublicModule } from "./modules/public/public.module.js";
import { RegistrationsModule } from "./modules/registrations/registrations.module.js";
import { SitesModule } from "./modules/sites/sites.module.js";
import { PrismaModule } from "./prisma/prisma.module.js";

/** Who issued a token, and who it is for (design.md §1). */
const JWT_ISSUER = "chlat-park";
const JWT_AUDIENCE = "chlat-park-api";

/**
 * The API's root module.
 *
 * The global providers are the API's cross-cutting contract:
 *
 * | Provider | Responsibility |
 * |---|---|
 * | `JwtAuthGuard` | *Who* the caller is (token + CSRF). Skipped on `@Public()` routes. |
 * | `PermissionsGuard` | *What* the caller may do. Deny by default. |
 * | `ActiveSessionGuard` | Is the account still active and the session still open? (database) |
 * | `SiteScopeGuard` | *Where*: is the target site one the actor may act at? (database) |
 * | `AllExceptionsFilter` | Every failure becomes the same error envelope. |
 *
 * `TransformInterceptor` wraps every successful response in the same
 * envelope.
 *
 * The guards are registered in this order, and the order matters: the
 * authentication guard must attach the actor before the permission guard
 * looks for it, the deny-by-default check runs before any database query, and
 * the site is checked only once the actor is known to be active.
 *
 * `JwtModule` is global so `AuthModule` signs tokens with the same secret,
 * issuer and audience this guard verifies them with.
 */
@Module({
  imports: [
    JwtModule.register({
      global: true,
      secret: getEnv().JWT_ACCESS_SECRET,
      signOptions: {
        expiresIn: getEnv().JWT_ACCESS_TTL,
        issuer: JWT_ISSUER,
        audience: JWT_AUDIENCE,
      },
      verifyOptions: { issuer: JWT_ISSUER, audience: JWT_AUDIENCE },
    }),
    ThrottlerModule.forRoot([
      {
        ttl: getEnv().RATE_LIMIT_TTL_MS,
        limit: getEnv().RATE_LIMIT_LIMIT,
      },
    ]),
    PrismaModule,
    AuthorizationModule,
    AuditModule,
    PlatesModule,
    HealthModule,
    AuthModule,
    SitesModule,
    ParkingSessionsModule,
    MembersModule,
    RegistrationsModule,
    GateModule,
    GuestsModule,
    PublicModule,
    PaymentsModule,
    AdminModule,
  ],
  providers: [
    { provide: APP_INTERCEPTOR, useClass: TransformInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    { provide: APP_GUARD, useClass: ActiveSessionGuard },
    { provide: APP_GUARD, useClass: SiteScopeGuard },
  ],
})
export class AppModule {}
