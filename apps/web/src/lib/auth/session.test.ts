import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `lookupActor` must keep "signed out" and "the API is down" apart: the first
 * sends the visitor to sign in, the second shows "Try again" and keeps them
 * on their page.
 */

let token: string | undefined = "access-token";

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (name === "chlat_at" && token ? { value: token } : undefined),
  }),
}));

const { lookupActor, loadActor } = await import("./session");

const user = {
  id: "3f6d5b1e-1a2b-4c3d-8e9f-0a1b2c3d4e5f",
  email: "admin@chlatpark.local",
  displayName: "Admin",
  role: "super_admin",
  scopeKind: "platform",
};

function answer(status: number, body: unknown = {}): typeof fetch {
  return (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;
}

describe("lookupActor", () => {
  beforeEach(() => {
    token = "access-token";
  });

  it("is signed out with no access token, without calling the API", async () => {
    token = undefined;
    const fetchImpl = vi.fn();
    expect(await lookupActor(fetchImpl as unknown as typeof fetch)).toEqual({ kind: "signedOut" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns the actor from /auth/me", async () => {
    const lookup = await lookupActor(answer(200, { data: { user, permissions: ["a"] } }));
    expect(lookup).toEqual({
      kind: "ok",
      actor: {
        userId: user.id,
        email: user.email,
        displayName: "Admin",
        role: "super_admin",
        scopeKind: "platform",
        permissions: ["a"],
      },
    });
  });

  it("is signed out when the API refuses the token", async () => {
    expect(await lookupActor(answer(401))).toEqual({ kind: "signedOut" });
    expect(await lookupActor(answer(403))).toEqual({ kind: "signedOut" });
  });

  it("is unavailable when the API is down, busy or broken", async () => {
    const refused = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    expect(await lookupActor(refused)).toEqual({ kind: "unavailable" });
    expect(await lookupActor(answer(500))).toEqual({ kind: "unavailable" });
    expect(await lookupActor(answer(503))).toEqual({ kind: "unavailable" });
    expect(await lookupActor(answer(429))).toEqual({ kind: "unavailable" });
  });

  it("keeps loadActor's old answer: the actor or null", async () => {
    expect(await loadActor(answer(200, { data: { user } }))).not.toBeNull();
    expect(await loadActor(answer(503))).toBeNull();
  });
});
