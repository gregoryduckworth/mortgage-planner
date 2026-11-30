import { allowanceBreaches, type AllowanceBreach } from "./allowance.js";
import type { Scenario } from "./schema.js";
import { rateAt } from "./rates.js";
import { overpaymentSchedule, type PaymentSchedule } from "./schedule.js";
import { simulate } from "./simulate.js";

/** What moving the extra to the other parts would do, worked out by running the plan that way. */
export interface MoveImpact {
  /** Parts (indexes among those with an amount) that would take the extra. */
  receivers: number[];
  /** Early repayment charges left after moving it (0 when the other parts have room for it all). */
  charges: number;
  /** Interest compared with the plan as it is: positive is more. */
  interestChange: number;
  /** When the mortgage would be paid off, and how many months later (positive) or sooner than now. */
  payoff: { year: number; month: number } | null;
  payoffChange: number;
  /** Which part to send each overpayment to, and when to switch, to keep within the allowances. */
  schedule: PaymentSchedule | null;
}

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
   * Moving what's over the allowance to the other parts, as the "within-allowance" setting does; null
   * if the plan already does, or it wouldn't reduce the charges.
   */
  move: MoveImpact | null;
  /** The cheapest way to handle what's over the allowance; avoiding the charge wins a tie. */
  best: "move" | "wait" | "pay";
}

const monthIndex = (year: number, month: number): number => year * 12 + month - 1;
const round2 = (value: number): number => Math.round(value * 100) / 100;

const monthsApart = (a: { year: number; month: number }, b: { year: number; month: number }): number =>
  monthIndex(b.year, b.month) - monthIndex(a.year, a.month);

/**
 * Runs the plan with each charged part kept within its allowance, and compares it with the plan as
 * it is: the charges left, the interest, and when it's paid off.
 */
export function moveImpact(scenario: Scenario, charge: number, overYears: ReadonlySet<number>): MoveImpact | null {
  if (scenario.allocation === "within-allowance") return null;
  const moved: Scenario = { ...scenario, allocation: "within-allowance" };
  const before = simulate(scenario);
  const after = simulate(moved);
  const charges = round2(allowanceBreaches(moved, after).reduce((sum, b) => sum + (b.charge ?? 0), 0));
  if (charges >= charge - 0.5) return null;

  // The parts paid more than before in the years the plan was over the allowance.
  const parts = scenario.parts.filter((p) => p.amount > 0);
  const paid = (result: typeof before, i: number) =>
    result.months.reduce((sum, m) => (overYears.has(m.year) ? sum + (m.partOverpaid[i] ?? 0) : sum), 0);
  const receivers = parts.flatMap((_, i) => (paid(after, i) > paid(before, i) + 0.5 ? [i] : []));

  return {
    receivers,
    charges,
    interestChange: round2(after.totalInterest - before.totalInterest),
    payoff: after.payoff,
    payoffChange: before.payoff && after.payoff ? monthsApart(before.payoff, after.payoff) : 0,
    schedule: overpaymentSchedule(moved, after),
  };
}

/**
 * How to avoid the charge on overpayments over the allowance, or null when nothing goes over or a
 * charge's rates aren't set. Waiting is costed as simple interest on each amount, at its part's
 * rate, from when it's planned until the month after that part's charge ends. Moving the extra to
 * the other parts is worked out by running the plan that way.
 */
export function chargeAdvice(scenario: Scenario, breaches: AllowanceBreach[]): ChargeAdvice | null {
  if (breaches.length === 0 || breaches.some((b) => b.charge === null)) return null;
  const parts = scenario.parts.filter((p) => p.amount > 0);
  const start = monthIndex(scenario.startYear, scenario.startMonth);

  let waitCost = 0;
  let latestEnd = -Infinity;
  for (const piece of breaches.flatMap((b) => b.pieces)) {
    const part = parts[piece.part];
    const erc = part?.earlyRepaymentCharge;
    if (!part || !erc) continue;
    const at = monthIndex(piece.year, piece.month);
    const end = monthIndex(erc.untilYear, erc.untilMonth);
    latestEnd = Math.max(latestEnd, end);
    waitCost += (piece.amount * rateAt(scenario, part, at - start) * (end + 1 - at)) / 12;
  }

  const charge = round2(breaches.reduce((sum, b) => sum + (b.charge ?? 0), 0));
  const move = moveImpact(scenario, charge, new Set(breaches.map((b) => b.year)));
  const costs = { move: move ? round2(move.interestChange + move.charges) : Infinity, wait: round2(waitCost), pay: charge };
  const best = (["move", "wait", "pay"] as const).reduce((a, b) => (costs[b] < costs[a] ? b : a));

  return {
    charge,
    over: round2(breaches.reduce((sum, b) => sum + b.over, 0)),
    waitCost: costs.wait,
    chargeEnds: { year: Math.floor(latestEnd / 12), month: (latestEnd % 12) + 1 },
    move,
    best,
  };
}
