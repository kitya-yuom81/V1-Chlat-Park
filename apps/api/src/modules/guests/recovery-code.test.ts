import { RecoverGuestRequestSchema } from "@chlat/contracts";
import { describe, expect, it } from "vitest";

import { newRecoveryCode, RECOVERY_ALPHABET } from "./recovery-code.js";

describe("guest recovery code (ADR-014 §4)", () => {
  it("is XXXX-XXXX, the shape the recover route accepts", () => {
    for (let index = 0; index < 200; index += 1) {
      const code = newRecoveryCode();
      expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
      expect(
        RecoverGuestRequestSchema.safeParse({
          siteCode: "aupp-main-gate",
          plateId: "1AB-2345",
          recoveryCode: code,
        }).success,
      ).toBe(true);
    }
  });

  it("never uses a character that is easy to misread (I, O, 0, 1)", () => {
    expect(RECOVERY_ALPHABET).toHaveLength(32);
    expect(RECOVERY_ALPHABET).not.toMatch(/[IO01]/);
  });

  it("does not repeat (a thousand codes, a thousand different values)", () => {
    const codes = new Set(Array.from({ length: 1000 }, () => newRecoveryCode()));
    expect(codes.size).toBe(1000);
  });
});
