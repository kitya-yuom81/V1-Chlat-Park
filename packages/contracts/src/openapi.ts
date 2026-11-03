import { createDocument } from "zod-openapi";
import type { ZodOpenApiPathItemObject } from "zod-openapi";
import { API_PREFIX } from "./prefix.js";
import { ROUTES, routeKey } from "./routes/index.js";

/**
 * The OpenAPI 3.1 document.
 *
 * It is assembled from the same route definitions and the same Zod schemas
 * the API validates requests with, so the published contract cannot drift
 * away from the implementation.
 */

// The prefix lives in its own dependency-free module so the web app can
// import it without pulling the OpenAPI generator into the browser bundle.
// It is re-exported here because this is where a reader looks for it.
export { API_PREFIX };

/** The OpenAPI version this document declares. */
export const OPENAPI_VERSION = "3.1.0";

/** The document's metadata. */
export const OPENAPI_INFO = {
  title: "Chlat-Park API",
  version: "1.0.0",
  description: [
    "Chlat-Park is motorcycle parking for AUPP, run as a web app (V1 rider flow, ADR-014).",
    "",
    "- **Members** register once with a phone number and two photos. A guard approves the",
    "  registration, and the member enters with a SmartPass QR that stays the same until",
    '  they tap "Change QR".',
    "- **Guests** never register. They scan the poster at the gate, type the plate, and show",
    "  the guest QR to the guard, who checks the plate and lets them in.",
    "- **Leaving:** the rider sees the fee, pays by KHQR (a test bank in development), and",
    "  shows the exit pass; the guard scans it and lets the motorcycle out.",
    "- **Admins** see revenue, adoption, sites, owners and the audit log. No plate is ever",
    "  returned by an admin report.",
    "",
    "Every route listed here is served by the API. Responses are wrapped as",
    "`{ success, data, message, error }`.",
  ].join("\n"),
  license: { name: "UNLICENSED" },
} as const;

/**
 * Group the routes into OpenAPI path items.
 *
 * Several routes may share a path (e.g. `GET /sites` and `POST /sites`); they
 * are merged into a single path item.
 */
export function buildPaths(): Record<string, ZodOpenApiPathItemObject> {
  const paths: Record<string, ZodOpenApiPathItemObject> = {};

  for (const route of ROUTES) {
    const fullPath = `${API_PREFIX}${route.path}`;
    const existing = paths[fullPath] ?? {};

    paths[fullPath] = {
      ...existing,
      ...route.pathItem,
    } as ZodOpenApiPathItemObject;
  }

  return paths;
}

/**
 * Build the full OpenAPI 3.1 document.
 *
 * `reused: "ref"` keeps the document readable: a schema used by more than one
 * operation is emitted once under `components/schemas` and referenced
 * elsewhere.
 */
export function buildOpenApiDocument(): ReturnType<typeof createDocument> {
  return createDocument({
    openapi: OPENAPI_VERSION,
    info: OPENAPI_INFO,
    paths: buildPaths(),
    servers: [
      { url: "http://localhost:3001", description: "Local development" },
      { url: "https://api.chlat-park.com", description: "Production" },
    ],
    tags: [
      { name: "auth", description: "Sign-in for staff, token rotation, and who is signed in" },
      {
        name: "members",
        description: "A member's account, motorcycles, SmartPass, parking and payments",
      },
      {
        name: "registrations",
        description: "The guard's checks: new registrations and new phones",
      },
      { name: "gate", description: "The guard at the gate: entry and exit scans" },
      { name: "guest", description: "Guests: entry, their session, paying and the exit pass" },
      { name: "parking-sessions", description: "Parking sessions at a site" },
      { name: "public", description: "No sign-in: a site by its poster code, and the test bank" },
      {
        name: "admin",
        description: "The platform admin's reports: revenue, adoption, sites, owners, audit",
      },
      { name: "health", description: "Liveness and readiness probes" },
    ],
    components: {
      securitySchemes: {
        accessToken: {
          type: "http",
          scheme: "bearer",
          bearerFormat: "JWT",
          description:
            "The access token issued by `POST /auth/login`. It is also delivered as an HttpOnly cookie.",
        },
      },
    },
    security: [{ accessToken: [] }],
  });
}

/** A summary of the documented surface, used by the API's route audit. */
export function routeSummary(): Array<{
  key: string;
  public: boolean;
  permissions: readonly string[];
}> {
  return ROUTES.map((route) => ({
    key: routeKey(route),
    public: route.public === true,
    permissions: route.permissions,
  }));
}
