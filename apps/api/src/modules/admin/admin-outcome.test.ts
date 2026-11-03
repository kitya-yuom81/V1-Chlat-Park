import { describe, expect, it } from "vitest";

import { outcomeOf } from "./admin-directory.service.js";

describe("audit outcome", () => {
  it.each([
    ["authz.scope_denied", "DENIED"],
    ["auth.login_failed", "FAILURE"],
    ["auth.token_reuse_detected", "FAILURE"],
    ["auth.login", "SUCCESS"],
    ["session.completed", "SUCCESS"],
    ["payment.failed", "SUCCESS"],
  ])("%s is %s", (action, outcome) => {
    expect(outcomeOf(action)).toBe(outcome);
  });
});
