import "reflect-metadata";
// Must stay above every other local import: it loads `.env` before
// `app.module.ts` reads the environment. See `load-env.ts`.
import "./load-env.js";

import { ValidationPipe } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { apiReference } from "@scalar/nestjs-api-reference";

import { API_PREFIX, buildOpenApiDocument } from "@chlat/contracts";

import { AppModule } from "./app.module.js";
import { getEnv } from "./config/env.js";

/**
 * The API's entrypoint.
 *
 * The bootstrap does five things and nothing else:
 *
 * 1. Validates the environment (and refuses to start when it is invalid).
 * 2. Mounts every route under `/api/v1`.
 * 3. Outside production, serves the API reference at `/api/v1/docs`.
 * 4. Installs the global validation pipe and the CORS policy.
 * 5. Listens.
 *
 * The global prefix is `api/v1` and **only** `api/v1` — a controller must
 * never write `api/v1/` into its own `@Controller()` path, or the route
 * becomes `/api/v1/api/v1/…` and silently 404s.
 *
 * The prefix is defined once, in `packages/contracts` (`API_PREFIX`), and
 * imported here — the OpenAPI document, the generated typed client and this
 * server must never disagree about where a route lives.
 */
async function bootstrap(): Promise<void> {
  const env = getEnv();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    // The API answers JSON only; the body parser limit protects the login
    // and webhook endpoints from an oversized payload.
    bodyParser: true,
    logger: env.NODE_ENV === "test" ? false : undefined,
  });

  app.setGlobalPrefix(API_PREFIX);

  // The API reference at /api/v1/docs: every route, its permission, its
  // request and its answer, with a "Test Request" button. It is built from
  // the same contract as `specs/api/openapi.yaml`, so it can never drift.
  // It is plain Express middleware, outside the Nest guards — which is why it
  // is switched off in production: a public route map is free reconnaissance.
  if (env.NODE_ENV !== "production") {
    app.use(`${API_PREFIX}/docs`, apiReference({ content: buildOpenApiDocument() }));
  }

  app.useGlobalPipes(
    new ValidationPipe({
      // A request that carries a field the contract does not define is a 400,
      // not a silently ignored field. Every new query parameter must be
      // declared in the DTO.
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      whitelist: true,
    }),
  );

  app.enableCors({
    origin: env.CORS_ORIGINS,
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: [
      "Content-Type",
      "Authorization",
      "X-Request-Id",
      "Idempotency-Key",
      // The CSRF token a cookie-authenticated mutation must echo (AUTH-013).
      "X-CSRF-Token",
    ],
    exposedHeaders: ["X-Request-Id"],
    maxAge: 600,
  });

  // The API is mounted behind a proxy in production, so the client IP is
  // taken from the first hop in `X-Forwarded-For`. `trust proxy` is 1, not
  // `true`: trusting the whole chain would let a client spoof its own IP
  // and defeat the rate limit.
  app.set("trust proxy", 1);

  await app.listen(env.API_PORT, "0.0.0.0");

  console.warn(`[api] Chlat-Park API listening on http://0.0.0.0:${env.API_PORT}${API_PREFIX}`);
}

void bootstrap().catch((error: unknown) => {
  console.error("[api] Failed to start:", error);
  process.exitCode = 1;
});
