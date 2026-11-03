import { randomBytes } from "node:crypto";

/**
 * A KHQR payment provider (ADR-014 §5).
 *
 * The API asks the provider for a payment intent — a reference and the KHQR
 * text the rider's page shows as a QR — and the provider later reports the
 * result (a bank callback). The MVP has one provider, the **test bank**; a
 * real one (Bakong / a bank) implements the same interface after the MVP.
 */
export interface PaymentProvider {
  /** Stored in `payments.provider`. */
  readonly name: string;

  createIntent(input: {
    paymentId: string;
    amountMinor: number;
    currency: string;
  }): Promise<{ reference: string; khqrString: string }>;
}

/**
 * The test bank: a stand-in provider for development and demos.
 *
 * Its KHQR text is clearly fake — no banking app will pay it. A demo pays it
 * with `POST /payments/test-bank/{paymentId}/confirm`, which plays the bank's
 * callback (`PaymentsService.confirmTestBank`).
 */
export class TestBankProvider implements PaymentProvider {
  readonly name = "test-bank";

  createIntent(input: { paymentId: string; amountMinor: number; currency: string }) {
    const reference = `TB-${randomBytes(9).toString("base64url")}`;
    return Promise.resolve({
      reference,
      khqrString: TestBankProvider.khqrString(reference, input.amountMinor, input.currency),
    });
  }

  /** The test bank's QR text for a reference — the same every time it is asked for. */
  static khqrString(reference: string, amountMinor: number, currency: string): string {
    return `chlatpark-testbank://pay?ref=${reference}&amount=${amountMinor}&currency=${currency}`;
  }
}
