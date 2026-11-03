import { PricingConfigSchema, type PricingConfig } from "@chlat/contracts";

/**
 * The parking fee (ADR-012 §11). Pure functions: no database, no clock of
 * their own — the caller passes the times — so the preview a rider sees and
 * the amount charged at exit come from the **same** calculation.
 *
 * - Every amount is an integer number of **minor units** (riel for KHR, cents
 *   for USD). There is no floating-point money.
 * - The duration is counted in **whole minutes, rounded down**: 10 min 59 s is
 *   10 minutes. Any doubt goes to the rider.
 * - The rounding to billing units happens **once**, at the end.
 * - The fee is never negative.
 */

/** Minor digits per currency (ADR-012 §2). An unknown currency gets 2. */
const MINOR_DIGITS: Readonly<Record<string, number>> = { KHR: 0, USD: 2, THB: 2 };

export interface FeeResult {
  amountMinor: number;
  currency: string;
  durationMinutes: number;
}

/**
 * Read a stored pricing configuration (`pricing_policies.configurationJson`).
 *
 * @throws {Error} when the stored JSON is not a valid configuration — a data
 *         problem, never something a rider caused.
 */
export function readPricingConfig(json: unknown): PricingConfig {
  return PricingConfigSchema.parse(json);
}

/** Whole minutes between entry and `now`, rounded down, never negative. */
export function durationMinutes(entryAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - entryAt.getTime()) / 60_000));
}

/** The fee for a stay of `minutes` under a policy. */
export function feeForMinutes(config: PricingConfig, minutes: number): number {
  const stay = Math.max(0, Math.floor(minutes));

  switch (config.ruleType) {
    case "FLAT":
      return Math.max(0, config.amountMinor);

    case "HOURLY": {
      const billable = Math.max(0, stay - config.graceMinutes);
      const units = Math.ceil(billable / config.perMinutes);
      const amount = units * config.rateMinor;
      return Math.max(
        0,
        config.maxAmountMinor === null ? amount : Math.min(amount, config.maxAmountMinor),
      );
    }

    case "TIERED": {
      // One band is chosen, never summed (ADR-012 §6). Bands are tried from
      // the shortest; the catch-all band (`upToMinutes: null`) is last.
      const bands = [...config.tiers].sort(
        (a, b) => (a.upToMinutes ?? Infinity) - (b.upToMinutes ?? Infinity),
      );
      const band = bands.find((tier) => tier.upToMinutes === null || stay <= tier.upToMinutes);
      // A stay longer than every bounded band, with no catch-all: the
      // longest band's price applies.
      return Math.max(0, (band ?? bands.at(-1))?.amountMinor ?? 0);
    }
  }
}

/** The fee for a session that entered at `entryAt`, at `now`. */
export function calculateFee(config: PricingConfig, entryAt: Date, now: Date): FeeResult {
  const minutes = durationMinutes(entryAt, now);
  return {
    amountMinor: feeForMinutes(config, minutes),
    currency: config.currency,
    durationMinutes: minutes,
  };
}

/** `2000, "KHR"` → `2,000 KHR`; `150, "USD"` → `1.50 USD`. */
export function formatAmount(amountMinor: number, currency: string): string {
  const digits = MINOR_DIGITS[currency] ?? 2;
  const major = amountMinor / 10 ** digits;
  const text = major.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
  return `${text} ${currency}`;
}

/** One line for the poster and wall pages: what parking here costs. */
export function priceSummary(config: PricingConfig): string {
  switch (config.ruleType) {
    case "FLAT":
      return `${formatAmount(config.amountMinor, config.currency)} per visit`;

    case "HOURLY": {
      const unit = config.perMinutes === 60 ? "hour" : `${config.perMinutes} min`;
      const parts = [`${formatAmount(config.rateMinor, config.currency)} per ${unit}`];
      if (config.graceMinutes > 0) parts.push(`first ${config.graceMinutes} min free`);
      if (config.maxAmountMinor !== null) {
        parts.push(`max ${formatAmount(config.maxAmountMinor, config.currency)}`);
      }
      return parts.join(", ");
    }

    case "TIERED": {
      const lowest = Math.min(...config.tiers.map((tier) => tier.amountMinor));
      return `From ${formatAmount(lowest, config.currency)}`;
    }
  }
}
