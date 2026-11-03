import { describe, expect, it } from "vitest";
import type { SessionStatus } from "@chlat/contracts";

import { ApiException } from "../../common/errors/api-exception.js";
import { assertTransition, canTransition, SESSION_TRANSITIONS } from "./session-state-machine.js";

/**
 * The exhaustive transition test (SESSION-008, parking-session T-E1).
 *
 * Every (from, to) pair of the six states is checked — 36 pairs — so adding or
 * removing a transition by accident fails this test.
 */

const ALL: SessionStatus[] = [
  "PENDING_CLAIM",
  "ACTIVE",
  "EXIT_PENDING",
  "COMPLETED",
  "CANCELLED",
  "MANUAL_REVIEW",
];

/** The allowed pairs, written out by hand from the spec — not derived from the code. */
const ALLOWED = new Set([
  "PENDING_CLAIM→ACTIVE",
  "PENDING_CLAIM→CANCELLED",
  "PENDING_CLAIM→MANUAL_REVIEW",
  "ACTIVE→EXIT_PENDING",
  "ACTIVE→MANUAL_REVIEW",
  "EXIT_PENDING→COMPLETED",
  "EXIT_PENDING→ACTIVE",
  "EXIT_PENDING→MANUAL_REVIEW",
  "MANUAL_REVIEW→ACTIVE",
  "MANUAL_REVIEW→EXIT_PENDING",
  "MANUAL_REVIEW→COMPLETED",
]);

describe("session state machine (SESSION-008)", () => {
  for (const from of ALL) {
    for (const to of ALL) {
      const allowed = ALLOWED.has(`${from}→${to}`);

      it(`${allowed ? "allows" : "refuses"} ${from} → ${to}`, () => {
        expect(canTransition(from, to)).toBe(allowed);

        if (allowed) {
          expect(() => assertTransition(from, to)).not.toThrow();
        } else {
          expect(() => assertTransition(from, to)).toThrow(ApiException);
        }
      });
    }
  }

  it("makes COMPLETED and CANCELLED terminal (SESSION-012)", () => {
    expect(SESSION_TRANSITIONS.COMPLETED).toEqual([]);
    expect(SESSION_TRANSITIONS.CANCELLED).toEqual([]);
  });

  it("answers 409 PARK_INVALID_TRANSITION and names both states", () => {
    try {
      assertTransition("COMPLETED", "ACTIVE");
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ApiException);
      expect((error as ApiException).code).toBe("PARK_INVALID_TRANSITION");
      expect((error as ApiException).getStatus()).toBe(409);
      expect((error as ApiException).details).toEqual({ from: "COMPLETED", to: "ACTIVE" });
    }
  });
});
