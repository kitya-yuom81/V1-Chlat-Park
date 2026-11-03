import type { NestExpressApplication } from "@nestjs/platform-express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { API_PREFIX, ROUTES, routeKey } from "@chlat/contracts";

import { createTestApp } from "./helpers/create-test-app.js";

/**
 * The contract and the API list the same routes.
 *
 * The API docs page (`/api/v1/docs`) is drawn from the contract's route
 * registry. Once, the registry held 26 planned routes that no controller
 * served, so the docs offered endpoints that answered 404. This test closes
 * that gap in both directions:
 *
 * - every route in the contract is served by a controller, and
 * - every route a controller serves is in the contract (so it is documented,
 *   and the route audit sees its permissions).
 *
 * The routes are read from Express after `app.init()`, so the answer is what
 * the running API really mounts, not what the source says.
 */

/** Routes that exist only for tests (the deny-by-default fixture). */
const TEST_ONLY_PATHS = new Set(["/test/unannotated"]);

interface ExpressLayer {
  route?: { path: string; methods: Record<string, boolean> };
}

/** `GET /members/me/sessions/{sessionId}` for every mounted route. */
function servedRoutes(app: NestExpressApplication): string[] {
  const instance = app.getHttpAdapter().getInstance() as {
    router?: { stack: ExpressLayer[] };
    _router?: { stack: ExpressLayer[] };
  };
  const stack = (instance.router ?? instance._router)?.stack ?? [];
  const keys = new Set<string>();

  for (const layer of stack) {
    if (!layer.route || !layer.route.path.startsWith(API_PREFIX)) continue;
    const path = layer.route.path.slice(API_PREFIX.length).replace(/:(\w+)/g, "{$1}");
    if (TEST_ONLY_PATHS.has(path)) continue;
    for (const [method, on] of Object.entries(layer.route.methods)) {
      if (on && method !== "_all") keys.add(`${method.toUpperCase()} ${path}`);
    }
  }
  return [...keys].sort();
}

describe("the route contract (e2e)", () => {
  let app: NestExpressApplication;
  let served: string[];

  beforeAll(async () => {
    app = await createTestApp();
    served = servedRoutes(app);
  });

  afterAll(async () => {
    await app?.close();
  });

  it("finds the mounted routes", () => {
    // A guard against the test passing vacuously if Express changes shape.
    expect(served.length).toBeGreaterThan(40);
  });

  it("serves every route in the contract", () => {
    const missing = ROUTES.map(routeKey).filter((key) => !served.includes(key));
    expect(missing, "listed in the contract but no controller serves them").toEqual([]);
  });

  it("lists every served route in the contract", () => {
    const contract = new Set(ROUTES.map(routeKey));
    const extra = served.filter((key) => !contract.has(key));
    expect(extra, "served by a controller but missing from the contract").toEqual([]);
  });
});
