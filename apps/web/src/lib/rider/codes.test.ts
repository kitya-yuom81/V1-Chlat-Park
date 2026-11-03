import { describe, expect, it } from "vitest";

import en from "../../messages/en.json";
import {
  onPhoneClock,
  RIDER_ERROR_KEYS,
  riderErrorKey,
  sessionStatusKey,
  tidyPlate,
  tidyRecoveryCode,
  toE164,
} from "./codes";

describe("toE164", () => {
  it("accepts the ways a Cambodian number is typed", () => {
    expect(toE164("012 345 678")).toBe("+85512345678");
    expect(toE164("12345678")).toBe("+85512345678");
    expect(toE164("+855 12 345 678")).toBe("+85512345678");
    expect(toE164("00855 96 221 9044")).toBe("+855962219044");
    expect(toE164("096-221-904")).toBe("+85596221904");
  });

  it("keeps a full international number", () => {
    expect(toE164("+66812345678")).toBe("+66812345678");
  });

  it("refuses what cannot be a number", () => {
    expect(toE164("")).toBeNull();
    expect(toE164("12345")).toBeNull();
    expect(toE164("call me")).toBeNull();
  });
});

describe("tidy helpers", () => {
  it("upper-cases a plate", () => {
    expect(tidyPlate("  1ab-2345 ")).toBe("1AB-2345");
  });
  it("formats a loosely typed recovery code", () => {
    expect(tidyRecoveryCode("7k3m 9qx4")).toBe("7K3M-9QX4");
    expect(tidyRecoveryCode("7K3M-9QX4")).toBe("7K3M-9QX4");
  });
});

describe("riderErrorKey", () => {
  it("maps API codes to messages and never shows a raw code", () => {
    expect(riderErrorKey("MEMBER_PHONE_TAKEN")).toBe("phoneTaken");
    expect(riderErrorKey("PAYMENT_ALREADY_SETTLED")).toBe("alreadyPaid");
    expect(riderErrorKey("SOMETHING_NEW")).toBe("unknown");
  });

  it("has a message in the catalogue for every key", () => {
    const errors = (en as unknown as { rider: { errors: Record<string, string> } }).rider.errors;
    for (const key of RIDER_ERROR_KEYS) expect(errors[key], key).toBeTruthy();
  });
});

describe("sessionStatusKey", () => {
  it("turns an API status into a catalogue key", () => {
    expect(sessionStatusKey("PENDING_CLAIM")).toBe("sessionPendingClaim");
    expect(sessionStatusKey("COMPLETED")).toBe("sessionCompleted");
  });
});

describe("onPhoneClock", () => {
  it("moves an expiry onto a phone that is 20 minutes fast", () => {
    const server = Date.parse("2026-11-05T09:00:00.000Z");
    const phone = server + 20 * 60 * 1000;
    expect(onPhoneClock("2026-11-05T09:15:00.000Z", server, phone)).toBe(
      "2026-11-05T09:35:00.000Z",
    );
  });

  it("keeps the time when the server clock is unknown or the date is bad", () => {
    expect(onPhoneClock("2026-11-05T09:15:00.000Z")).toBe("2026-11-05T09:15:00.000Z");
    expect(onPhoneClock("not a date", 1)).toBe("not a date");
  });
});
