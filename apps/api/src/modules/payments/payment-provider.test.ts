import { describe, expect, it } from "vitest";

import { TestBankProvider } from "./payment-provider.js";

describe("TestBankProvider", () => {
  const bank = new TestBankProvider();

  it("is stored as `test-bank`", () => {
    expect(bank.name).toBe("test-bank");
  });

  it("makes a reference and a KHQR text with the amount and currency", async () => {
    const intent = await bank.createIntent({
      paymentId: "8b4f6f0e-7c55-4a8a-9d6e-3f1b7d0c2a11",
      amountMinor: 2000,
      currency: "KHR",
    });
    expect(intent.reference).toMatch(/^TB-[A-Za-z0-9_-]{12}$/);
    expect(intent.khqrString).toBe(
      `chlatpark-testbank://pay?ref=${intent.reference}&amount=2000&currency=KHR`,
    );
  });

  it("gives every intent its own reference", async () => {
    const input = { paymentId: "p", amountMinor: 1, currency: "KHR" };
    const [a, b] = await Promise.all([bank.createIntent(input), bank.createIntent(input)]);
    expect(a.reference).not.toBe(b.reference);
  });

  it("rebuilds the same KHQR text for a pending intent", () => {
    expect(TestBankProvider.khqrString("TB-x", 1500, "KHR")).toBe(
      "chlatpark-testbank://pay?ref=TB-x&amount=1500&currency=KHR",
    );
  });
});
