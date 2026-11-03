import { type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { describe, expect, it, vi } from "vitest";

import type { AuditService } from "../../modules/audit/audit.service.js";
import type { PrismaService } from "../../prisma/prisma.service.js";
import { ACTOR_HEADER, type ActorContext } from "../auth/actor.js";
import type { ScopeResolver } from "../authorization/scope-resolver.service.js";
import { RequirePermissions } from "../decorators/require-permissions.decorator.js";
import { ApiException } from "../errors/api-exception.js";
import { SiteScopeGuard } from "./site-scope.guard.js";

/**
 * The "Guard A cannot act at Site B" proof, without a database.
 *
 * The scope resolver and Prisma are replaced by small fakes: Guard A is
 * assigned to Site A only, and one session lives at Site B.
 */

const SITE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SITE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const SESSION_AT_B = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";

const guardA: ActorContext = {
  userId: "11111111-2222-4333-8444-555555555555",
  role: "guard",
  scopeKind: "assigned",
  ownerProfileId: null,
  guardProfileId: "66666666-7777-4888-9999-aaaaaaaaaaaa",
  authzVersion: 1,
  sessionId: "77777777-7777-4777-8777-777777777777",
};

class Routes {
  @RequirePermissions("site.sessions.read")
  siteScoped(): void {}

  @RequirePermissions("platform.sites.read")
  platformOnly(): void {}
}

function contextFor(handler: object, request: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => Routes,
    switchToHttp: () => ({ getRequest: () => ({ [ACTOR_HEADER]: guardA, ...request }) }),
  } as unknown as ExecutionContext;
}

function makeGuard() {
  const scope = {
    isInScope: vi.fn(async (_actor: ActorContext, siteId: string) => siteId === SITE_A),
  } as unknown as ScopeResolver;

  const prisma = {
    parkingSession: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) =>
        where.id === SESSION_AT_B ? { siteId: SITE_B } : null,
      ),
    },
  } as unknown as PrismaService;

  const audit = { writeSafely: vi.fn(async () => undefined) };

  const guard = new SiteScopeGuard(
    new Reflector(),
    scope,
    prisma,
    audit as unknown as AuditService,
  );

  return { guard, audit };
}

async function codeOf(promise: Promise<unknown>): Promise<string | undefined> {
  try {
    await promise;
    return undefined;
  } catch (error) {
    return error instanceof ApiException ? error.code : "not-an-api-exception";
  }
}

describe("SiteScopeGuard", () => {
  const handler = Routes.prototype.siteScoped;

  it("allows Guard A at Site A (query string)", async () => {
    const { guard } = makeGuard();
    await expect(
      guard.canActivate(contextFor(handler, { query: { siteId: SITE_A } })),
    ).resolves.toBe(true);
  });

  it("refuses Guard A at Site B with AUTHZ_SCOPE_DENIED, and audits it", async () => {
    const { guard, audit } = makeGuard();

    expect(
      await codeOf(guard.canActivate(contextFor(handler, { query: { siteId: SITE_B } }))),
    ).toBe("AUTHZ_SCOPE_DENIED");
    expect(audit.writeSafely).toHaveBeenCalledWith(
      expect.objectContaining({ action: "authz.scope_denied", siteId: SITE_B }),
    );
  });

  it("reads the site from the body too (POST /parking-sessions)", async () => {
    const { guard } = makeGuard();
    expect(await codeOf(guard.canActivate(contextFor(handler, { body: { siteId: SITE_B } })))).toBe(
      "AUTHZ_SCOPE_DENIED",
    );
  });

  it("finds the site through a :sessionId parameter", async () => {
    const { guard } = makeGuard();
    expect(
      await codeOf(guard.canActivate(contextFor(handler, { params: { sessionId: SESSION_AT_B } }))),
    ).toBe("AUTHZ_SCOPE_DENIED");
  });

  it("answers PARK_SESSION_NOT_FOUND for an unknown session", async () => {
    const { guard } = makeGuard();
    expect(
      await codeOf(guard.canActivate(contextFor(handler, { params: { sessionId: "not-a-uuid" } }))),
    ).toBe("PARK_SESSION_NOT_FOUND");
  });

  it("denies a site-scoped route that names no site at all", async () => {
    const { guard } = makeGuard();
    expect(await codeOf(guard.canActivate(contextFor(handler, {})))).toBe("AUTHZ_SCOPE_DENIED");
  });

  it("answers 400 for a malformed site id instead of a scope verdict", async () => {
    const { guard } = makeGuard();
    expect(
      await codeOf(guard.canActivate(contextFor(handler, { query: { siteId: "site-b" } }))),
    ).toBe("VALIDATION_FAILED");
  });

  it("leaves a route without a site-scoped permission to the other guards", async () => {
    const { guard } = makeGuard();
    await expect(guard.canActivate(contextFor(Routes.prototype.platformOnly, {}))).resolves.toBe(
      true,
    );
  });
});
