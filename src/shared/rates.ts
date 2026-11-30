import type { Part, Scenario } from "./schema.js";

/** Used until a scenario's own rates are entered: a typical SVR, and the base rate to start from. */
export const DEFAULT_SVR = 0.075;
export const DEFAULT_BASE_RATE = 0.0375;

const monthIndex = (year: number, month: number): number => year * 12 + month - 1;
/** Rates are kept to a thousandth of a percent, so a base rate plus a margin compares cleanly. */
const tidy = (rate: number): number => Math.round(rate * 1e5) / 1e5;

export type RateScenario = Pick<Scenario, "startYear" | "startMonth" | "svr" | "baseRate" | "baseRateChanges">;

/** The calendar month of the payment `t` months after the first. */
export function monthAt(scenario: Pick<Scenario, "startYear" | "startMonth">, t: number): { year: number; month: number } {
  const index = monthIndex(scenario.startYear, scenario.startMonth) + t;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

/**
 * The base rate in a calendar month: the latest change that has started, or the base rate entered.
 * Of two changes in the same month, the first listed counts, as with a part's rate changes.
 */
export function baseRateAt(scenario: Pick<Scenario, "baseRate" | "baseRateChanges">, year: number, month: number): number {
  const at = monthIndex(year, month);
  let rate = scenario.baseRate ?? DEFAULT_BASE_RATE;
  let latest = -Infinity;
  for (const c of scenario.baseRateChanges ?? []) {
    const from = monthIndex(c.fromYear, c.fromMonth);
    if (from <= at && from > latest) {
      latest = from;
      rate = c.rate;
    }
  }
  return rate;
}

/**
 * The lender's SVR in a calendar month. It moves with the base rate: a base rate change from the
 * rate entered moves the SVR by as much, as lenders usually pass base rate changes on.
 */
export function svrAt(scenario: Pick<Scenario, "svr" | "baseRate" | "baseRateChanges">, year: number, month: number): number {
  const svr = scenario.svr ?? DEFAULT_SVR;
  const moved = baseRateAt(scenario, year, month) - (scenario.baseRate ?? DEFAULT_BASE_RATE);
  return tidy(Math.max(0, svr + moved));
}

/** Whether the part's deal has ended by a calendar month, so it pays the SVR. */
export function onSvr(part: Pick<Part, "dealEnd">, year: number, month: number): boolean {
  return !!part.dealEnd && monthIndex(year, month) > monthIndex(part.dealEnd.year, part.dealEnd.month);
}

/** The part's deal rate in a calendar month: fixed, the base rate plus its margin, or the SVR less its discount. */
export function dealRate(scenario: RateScenario, part: Part, year: number, month: number): number {
  switch (part.rateType ?? "fixed") {
    case "tracker":
      return tidy(baseRateAt(scenario, year, month) + (part.margin ?? 0));
    case "variable":
      return tidy(Math.max(0, svrAt(scenario, year, month) - (part.margin ?? 0)));
    default:
      return part.annualRate;
  }
}

/**
 * A part's interest rate for the payment `t` months after the first (0 = the first). A rate change
 * replaces the rate from its month on, say for a new deal on remortgaging. Otherwise the part pays its
 * deal rate until the deal ends, then the SVR. Of two changes after the same number of months, the
 * first listed counts.
 */
export function rateAt(scenario: RateScenario, part: Part, t: number): number {
  const change = part.rateChanges.reduce<Part["rateChanges"][number] | null>(
    (latest, c) => (c.afterMonths <= t && (!latest || c.afterMonths > latest.afterMonths) ? c : latest),
    null,
  );
  if (change) return change.annualRate;
  const { year, month } = monthAt(scenario, t);
  return onSvr(part, year, month) ? svrAt(scenario, year, month) : dealRate(scenario, part, year, month);
}

/**
 * Which of the lender's rates the scenario's parts use: the SVR (after a deal ends, or for a variable
 * deal) and the base rate (for a tracker, or for how the SVR moves).
 */
export function usesRates(scenario: Pick<Scenario, "parts">): { svr: boolean; baseRate: boolean } {
  const parts = scenario.parts.filter((p) => p.amount > 0);
  const svr = parts.some((p) => p.dealEnd || p.rateType === "variable");
  return { svr, baseRate: svr || parts.some((p) => p.rateType === "tracker") };
}

/**
 * The margin that keeps a part's rate in its first month the same when it switches rate type: a
 * tracker's margin over the base rate, or a variable deal's discount off the SVR. Rounded to a
 * hundredth of a percent, and never below 0.
 */
export function marginFor(scenario: RateScenario, part: Part, to: "tracker" | "variable"): number {
  const { year, month } = monthAt(scenario, 0);
  const rate = dealRate(scenario, part, year, month);
  const margin = to === "tracker" ? rate - baseRateAt(scenario, year, month) : svrAt(scenario, year, month) - rate;
  return Math.max(0, Math.round(margin * 1e4) / 1e4);
}
