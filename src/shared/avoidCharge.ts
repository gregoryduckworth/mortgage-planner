import type { AllowanceBreach } from "./allowance.js";
import { DEFAULT_ALLOWANCE, type Scenario } from "./schema.js";
import { rateAt } from "./simulate.js";

/** What the options for avoiding an early repayment charge would cost, from a scenario's own figures. */
export interface ChargeAdvice {
  /** The estimated charge on everything over the allowance. */
  charge: number;
  /** Everything over the allowance, across all years. */
  over: number;
  /**
   * The extra interest from holding back what's over the allowance and paying it in the month after
   * each part's charge ends, instead of when it's planned.
   */
  waitCost: number;
  /** The latest month in which a charge applies to what's over. */
  chargeEnds: { year: number; month: number };
  /**
   * The part (index among those with an amount) with no early repayment charge and the highest rate,
   * to pay the extra into instead; null if there isn't one, or the allowance is for the whole mortgage.
   */
  freePart: number | null;
  /**
   * The interest given up by paying the extra into the free part rather than the charged one, until
   * the charge ends (after which overpayments can go back to the charged part). Null without a free part.
   */
  otherPartCost: number | null;
  /** The cheapest way to handle what's over the allowance; avoiding the charge wins a tie. */
  best: "other-part" | "wait" | "pay";
}

const monthIndex = (year: number, month: number): number => year * 12 + month - 1;
const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * How to avoid the charge on overpayments over the allowance, or null when nothing goes over or a
 * charge's rates aren't set. Waiting is costed as simple interest on each amount, at its part's
 * rate, from when it's planned until the month after that part's charge ends.
 */
export function chargeAdvice(scenario: Scenario, breaches: AllowanceBreach[]): ChargeAdvice | null {
  if (breaches.length === 0 || breaches.some((b) => b.charge === null)) return null;
  const parts = scenario.parts.filter((p) => p.amount > 0);
  const start = monthIndex(scenario.startYear, scenario.startMonth);

  const pieces = breaches.flatMap((b) => b.pieces);
  const firstAt = Math.min(...pieces.map((p) => monthIndex(p.year, p.month)));
  const { basis } = scenario.overpaymentAllowance ?? DEFAULT_ALLOWANCE;
  // Counted for each part on its own, paying a part with no charge doesn't touch the others' allowances.
  const freePart =
    basis === "per-part"
      ? (parts
          .map((p, i) => ({ p, i }))
          .filter(({ p }) => !p.earlyRepaymentCharge)
          .sort((a, b) => rateAt(b.p, firstAt - start) - rateAt(a.p, firstAt - start))[0]?.i ?? null)
      : null;

  let waitCost = 0;
  let otherPartCost = 0;
  let latestEnd = -Infinity;
  for (const piece of pieces) {
    const part = parts[piece.part];
    const erc = part?.earlyRepaymentCharge;
    if (!part || !erc) continue;
    const at = monthIndex(piece.year, piece.month);
    const end = monthIndex(erc.untilYear, erc.untilMonth);
    const years = (end + 1 - at) / 12;
    const rate = rateAt(part, at - start);
    latestEnd = Math.max(latestEnd, end);
    waitCost += piece.amount * rate * years;
    const free = freePart === null ? undefined : parts[freePart];
    if (free) otherPartCost += piece.amount * Math.max(0, rate - rateAt(free, at - start)) * years;
  }

  const charge = round2(breaches.reduce((sum, b) => sum + (b.charge ?? 0), 0));
  const costs = { "other-part": freePart === null ? Infinity : round2(otherPartCost), wait: round2(waitCost), pay: charge };
  const best = (["other-part", "wait", "pay"] as const).reduce((a, b) => (costs[b] < costs[a] ? b : a));

  return {
    charge,
    over: round2(breaches.reduce((sum, b) => sum + b.over, 0)),
    waitCost: costs.wait,
    chargeEnds: { year: Math.floor(latestEnd / 12), month: (latestEnd % 12) + 1 },
    freePart,
    otherPartCost: freePart === null ? null : costs["other-part"],
    best,
  };
}
