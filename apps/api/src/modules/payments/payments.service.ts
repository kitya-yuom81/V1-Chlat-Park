import { Injectable } from "@nestjs/common";
import type {
  ExitPass,
  FeeQuote,
  KhqrIntent,
  PaymentStatusResponse,
  TestBankConfirmRequest,
} from "@chlat/contracts";

import { hashOpaqueToken, newOpaqueToken } from "../../common/crypto/opaque-token.js";
import { ApiException } from "../../common/errors/api-exception.js";
import { getEnv } from "../../config/env.js";
import type { Prisma } from "../../generated/prisma/client.js";
import { PrismaService } from "../../prisma/prisma.service.js";
import { AuditService } from "../audit/audit.service.js";
import { calculateFee, readPricingConfig } from "../pricing/fee-calculator.js";
import { type PaymentProvider, TestBankProvider } from "./payment-provider.js";

/** How long a KHQR intent may be paid. After that a new one is made. */
export const KHQR_INTENT_TTL_MS = 15 * 60 * 1000;

/**
 * How long an exit pass works. It is also the grace after paying: the fee
 * charged is the amount paid, as long as the rider leaves within this time.
 */
export const EXIT_PASS_TTL_MS = 15 * 60 * 1000;

/** The statuses in which a session can be paid for and left. */
const PAYABLE = ["ACTIVE", "EXIT_PENDING"] as const;

type Tx = Prisma.TransactionClient;

/** A settled payment: what an exit pass is issued for. */
const SETTLED = ["PAID", "EXEMPT"] as const;

/**
 * The fee, the KHQR payment and the exit pass (ADR-014 §5), for members and
 * guests alike. The callers have already proven the caller owns the session
 * (a member's token, a guest's credential); this service only applies the
 * rules.
 *
 * 1. **The fee** comes from the session's frozen price (`calculateFee`), so
 *    the preview and the charge are the same calculation.
 * 2. **Pay** creates a KHQR intent with the provider and a `PENDING` payment.
 *    Asking again while it is pending returns the same intent; after
 *    `KHQR_INTENT_TTL_MS` it is marked `FAILED` and a new one is made.
 * 3. **The provider** reports the result (the test bank's confirm route in
 *    the MVP) → `PAID` or `FAILED`.
 * 4. **The exit pass** is issued only once the payment is `PAID` (or the fee
 *    is 0 → an `EXEMPT` row). Asking again issues a new pass and the
 *    previous one stops working. The guard scans it at the exit.
 *
 * Only `SHA-256(pass)` is stored. A session never has two `PAID` payments:
 * the `payments_one_paid_per_session` index refuses the second.
 */
@Injectable()
export class PaymentsService {
  private readonly provider: PaymentProvider = new TestBankProvider();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /**
   * The fee right now.
   *
   * @throws {ApiException} `EXIT_NOT_ACTIVE` when the session is not checked
   *         in (still waiting, or already finished).
   */
  async quote(sessionId: string, now = new Date()): Promise<FeeQuote> {
    const session = await this.prisma.parkingSession.findUniqueOrThrow({
      where: { id: sessionId },
      select: {
        id: true,
        status: true,
        entryAt: true,
        pricingPolicyVersion: true,
        pricingPolicy: { select: { configurationJson: true } },
      },
    });

    const fee = this.feeOf(session, now);
    return {
      sessionId: session.id,
      amountMinor: fee.amountMinor,
      currency: fee.currency,
      durationMinutes: fee.durationMinutes,
      pricingPolicyVersion: session.pricingPolicyVersion,
      quotedAt: now,
    };
  }

  /**
   * Pay by KHQR: the intent the rider's page shows as a QR.
   *
   * @throws {ApiException} `EXIT_NOT_ACTIVE`, `PAYMENT_ALREADY_SETTLED`
   *         (paid already, or nothing to pay), `PAYMENT_PROVIDER_FAILED`.
   */
  async pay(sessionId: string, actorUserId: string | null): Promise<KhqrIntent> {
    return this.prisma.$transaction(async (tx) => {
      // One payment at a time per session: two taps on "Pay" make one intent.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`pay:${sessionId}`}, 0))`;

      const session = await tx.parkingSession.findUniqueOrThrow({
        where: { id: sessionId },
        select: {
          id: true,
          siteId: true,
          status: true,
          entryAt: true,
          pricingPolicy: { select: { configurationJson: true } },
        },
      });
      const now = new Date();
      const fee = this.feeOf(session, now);

      const payments = await tx.payment.findMany({
        where: { sessionId, status: { in: ["PAID", "EXEMPT", "PENDING"] } },
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          provider: true,
          providerReference: true,
          amountMinor: true,
          currency: true,
          createdAt: true,
        },
      });

      if (payments.some((payment) => payment.status === "PAID" || payment.status === "EXEMPT")) {
        throw new ApiException("PAYMENT_ALREADY_SETTLED", "This parking is already paid.");
      }
      if (fee.amountMinor === 0) {
        throw new ApiException(
          "PAYMENT_ALREADY_SETTLED",
          "There is nothing to pay. Get the exit pass.",
        );
      }

      const pending = payments.find((payment) => payment.status === "PENDING");
      if (pending) {
        const expiresAt = new Date(pending.createdAt.getTime() + KHQR_INTENT_TTL_MS);
        if (expiresAt > now && pending.providerReference) {
          // The same intent again: the amount was fixed when it was made.
          return {
            paymentId: pending.id,
            provider: pending.provider ?? this.provider.name,
            khqrString: TestBankProvider.khqrString(
              pending.providerReference,
              pending.amountMinor,
              pending.currency,
            ),
            amountMinor: pending.amountMinor,
            currency: pending.currency,
            expiresAt,
          };
        }
        await tx.payment.update({
          where: { id: pending.id },
          data: { status: "FAILED", reason: "The KHQR expired before it was paid." },
        });
      }

      const payment = await tx.payment.create({
        data: {
          sessionId,
          siteId: session.siteId,
          amountMinor: fee.amountMinor,
          currency: fee.currency,
          method: "KHQR",
          status: "PENDING",
          provider: this.provider.name,
          reason: "Rider payment by KHQR",
        },
        select: { id: true, createdAt: true },
      });

      let intent: { reference: string; khqrString: string };
      try {
        intent = await this.provider.createIntent({
          paymentId: payment.id,
          amountMinor: fee.amountMinor,
          currency: fee.currency,
        });
      } catch {
        throw new ApiException("PAYMENT_PROVIDER_FAILED");
      }

      await tx.payment.update({
        where: { id: payment.id },
        data: { providerReference: intent.reference },
      });

      await this.audit.write(
        {
          action: "payment.intent_created",
          entityType: "payment",
          entityId: payment.id,
          siteId: session.siteId,
          actorUserId,
          metadata: {
            sessionId,
            amountMinor: fee.amountMinor,
            currency: fee.currency,
            provider: this.provider.name,
          },
        },
        tx,
      );

      return {
        paymentId: payment.id,
        provider: this.provider.name,
        khqrString: intent.khqrString,
        amountMinor: fee.amountMinor,
        currency: fee.currency,
        expiresAt: new Date(payment.createdAt.getTime() + KHQR_INTENT_TTL_MS),
      };
    });
  }

  /**
   * The state of a payment that belongs to `sessionId`.
   *
   * @throws {ApiException} `PAYMENT_NOT_FOUND` for any other payment.
   */
  async status(sessionId: string, paymentId: string): Promise<PaymentStatusResponse> {
    const payment = await this.prisma.payment.findFirst({
      where: { id: paymentId, sessionId },
      select: { id: true, status: true, amountMinor: true, currency: true, capturedAt: true },
    });
    if (!payment) {
      throw new ApiException("PAYMENT_NOT_FOUND");
    }
    return toStatus(payment);
  }

  /**
   * The test bank's callback: `PAID` or `FAILED` for a pending payment.
   *
   * Answers only while `PAYMENT_PROVIDER` is `test-bank`, and never in
   * production (a 404, as if the route did not exist) unless a pilot server
   * says so with `ALLOW_TEST_BANK=true`. Applying the same
   * result twice changes nothing; changing a settled result is refused.
   */
  async confirmTestBank(
    paymentId: string,
    input: TestBankConfirmRequest,
  ): Promise<PaymentStatusResponse> {
    const env = getEnv();
    const testBankOn = env.NODE_ENV !== "production" || env.ALLOW_TEST_BANK;
    if (!testBankOn || env.PAYMENT_PROVIDER !== "test-bank") {
      throw new ApiException("NOT_FOUND");
    }

    return this.prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        select: {
          id: true,
          status: true,
          provider: true,
          sessionId: true,
          siteId: true,
          amountMinor: true,
          currency: true,
          capturedAt: true,
        },
      });
      if (!payment || payment.provider !== "test-bank") {
        throw new ApiException("PAYMENT_NOT_FOUND");
      }

      if (payment.status === input.result) {
        return toStatus(payment);
      }
      if (payment.status !== "PENDING") {
        throw new ApiException("PAYMENT_ALREADY_SETTLED");
      }

      const now = new Date();
      const updated = await tx.payment.update({
        where: { id: payment.id },
        data:
          input.result === "PAID"
            ? { status: "PAID", capturedAt: now, confirmedAt: now }
            : { status: "FAILED", confirmedAt: now },
        select: { id: true, status: true, amountMinor: true, currency: true, capturedAt: true },
      });

      await this.audit.write(
        {
          action: input.result === "PAID" ? "payment.paid" : "payment.failed",
          entityType: "payment",
          entityId: payment.id,
          siteId: payment.siteId,
          actorUserId: null,
          metadata: { sessionId: payment.sessionId, provider: "test-bank" },
        },
        tx,
      );

      return toStatus(updated);
    });
  }

  /**
   * The exit pass. Only once the fee is settled; asking again replaces the
   * pass (a phone that died, a screenshot that was shared).
   *
   * @throws {ApiException} `EXIT_NOT_ACTIVE`, `EXIT_PAYMENT_PENDING` (paid,
   *         but the bank has not confirmed yet), `SCAN_UNPAID_FEE`.
   */
  async issueExitPass(sessionId: string, actorUserId: string | null): Promise<ExitPass> {
    const issued = await this.createExitPass(sessionId, actorUserId);
    return { sessionId, pass: { token: issued.token, expiresAt: issued.expiresAt } };
  }

  /**
   * Records an exit pass for a session whose fee is settled, and returns it.
   *
   * The rider's phone used to show this pass; with one QR for entry and exit
   * (ADR-014), the gate calls this when the guard scans the rider's own QR,
   * and the guard's approval then uses the pass up. Any earlier unused pass
   * of the session stops working.
   *
   * @throws {ApiException} `EXIT_PAYMENT_PENDING`, `SCAN_UNPAID_FEE`.
   */
  async createExitPass(
    sessionId: string,
    actorUserId: string | null,
  ): Promise<{ id: string; token: string; expiresAt: Date }> {
    const token = newOpaqueToken();

    const { id, expiresAt } = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`pay:${sessionId}`}, 0))`;

      const session = await tx.parkingSession.findUniqueOrThrow({
        where: { id: sessionId },
        select: {
          id: true,
          siteId: true,
          status: true,
          entryAt: true,
          pricingPolicy: { select: { configurationJson: true } },
        },
      });
      const now = new Date();
      const fee = this.feeOf(session, now);

      const settled = await this.settledPayment(tx, session, fee);

      await tx.exitPass.updateMany({
        where: { sessionId, usedAt: null, revokedAt: null },
        data: { revokedAt: now, revokedReason: "reissued" },
      });

      const passExpiresAt = new Date(now.getTime() + EXIT_PASS_TTL_MS);
      const pass = await tx.exitPass.create({
        data: {
          sessionId,
          paymentId: settled,
          tokenHash: hashOpaqueToken(token),
          expiresAt: passExpiresAt,
        },
        select: { id: true },
      });

      await this.audit.write(
        {
          action: "exit_pass.issued",
          entityType: "exit_pass",
          entityId: pass.id,
          siteId: session.siteId,
          actorUserId,
          metadata: { sessionId, paymentId: settled },
        },
        tx,
      );

      return { id: pass.id, expiresAt: passExpiresAt };
    });

    return { id, token, expiresAt };
  }

  // -------------------------------------------------------------------------

  /** The fee of a checked-in session, or `EXIT_NOT_ACTIVE`. */
  private feeOf(
    session: {
      status: string;
      entryAt: Date | null;
      pricingPolicy: { configurationJson: Prisma.JsonValue } | null;
    },
    now: Date,
  ) {
    if (
      !(PAYABLE as readonly string[]).includes(session.status) ||
      !session.entryAt ||
      !session.pricingPolicy
    ) {
      throw new ApiException(
        "EXIT_NOT_ACTIVE",
        session.status === "PENDING_CLAIM"
          ? "You are not checked in yet. Show your entry QR to the guard."
          : "This parking session has ended.",
      );
    }
    return calculateFee(
      readPricingConfig(session.pricingPolicy.configurationJson),
      session.entryAt,
      now,
    );
  }

  /**
   * The settled payment an exit pass is issued for: the `PAID` one, or —
   * when nothing is due — a new `EXEMPT` row, so every completed session
   * has exactly one settled payment behind its exit.
   */
  private async settledPayment(
    tx: Tx,
    session: { id: string; siteId: string },
    fee: { amountMinor: number; currency: string },
  ): Promise<string> {
    const payments = await tx.payment.findMany({
      where: { sessionId: session.id, status: { in: [...SETTLED, "PENDING"] } },
      orderBy: { createdAt: "desc" },
      select: { id: true, status: true },
    });

    const settled = payments.find((payment) =>
      (SETTLED as readonly string[]).includes(payment.status),
    );
    if (settled) return settled.id;

    if (fee.amountMinor === 0) {
      const exempt = await tx.payment.create({
        data: {
          sessionId: session.id,
          siteId: session.siteId,
          amountMinor: 0,
          currency: fee.currency,
          method: "KHQR",
          status: "EXEMPT",
          exemptionReason: "No fee due",
          reason: "No fee due",
        },
        select: { id: true },
      });
      return exempt.id;
    }

    if (payments.some((payment) => payment.status === "PENDING")) {
      throw new ApiException("EXIT_PAYMENT_PENDING");
    }
    throw new ApiException("SCAN_UNPAID_FEE", "Pay the parking fee first.");
  }
}

/** A payment row → the contract's `PaymentStatusResponse`. */
function toStatus(payment: {
  id: string;
  status: PaymentStatusResponse["status"];
  amountMinor: number;
  currency: string;
  capturedAt: Date | null;
}): PaymentStatusResponse {
  return {
    paymentId: payment.id,
    status: payment.status,
    amountMinor: payment.amountMinor,
    currency: payment.currency,
    paidAt: payment.capturedAt,
  };
}
