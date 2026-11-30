import { rateAt } from "./rates.js";
import type { Scenario } from "./schema.js";
import type { SimulationResult } from "./simulate.js";

type Month = { year: number; month: number };

/** A stretch of months in which the planned overpayment goes to the parts the same way. */
export interface PaymentRun {
  from: Month;
  to: Month;
  /** How many months the run covers (1 for a single payment). */
  months: number;
  /** What each part (index among those with an amount) gets each month. */
  amounts: number[];
  /** The parts that get some, in the order they're paid: highest rate first. */
  parts: number[];
}

/** Where to send overpayments while an early repayment charge applies, and where they go after. */
export interface PaymentSchedule {
  runs: PaymentRun[];
  /** The first overpayment after every charge has ended, and the parts it goes to; null if there's none. */
  after: { from: Month; parts: number[] } | null;
}

const monthIndex = ({ year, month }: Month): number => year * 12 + month - 1;
const sameAmounts = (a: number[], b: number[]): boolean => a.length === b.length && a.every((x, i) => Math.abs(x - (b[i] ?? 0)) < 0.005);

/**
 * Which part each planned overpayment goes to, month by month, while any part has an early repayment
 * charge, from the plan's own schedule: the instructions to give the lender. Months next to each
 * other that split the overpayment the same way are one run. Null if no part has a charge.
 */
export function overpaymentSchedule(scenario: Scenario, result: SimulationResult): PaymentSchedule | null {
  const parts = scenario.parts.filter((p) => p.amount > 0);
  const ends = parts.flatMap((p) => (p.earlyRepaymentCharge ? [monthIndex({ year: p.earlyRepaymentCharge.untilYear, month: p.earlyRepaymentCharge.untilMonth })] : []));
  if (ends.length === 0) return null;
  const lastCharge = Math.max(...ends);

  const runs: PaymentRun[] = [];
  let after: PaymentSchedule["after"] = null;
  for (const [t, row] of result.months.entries()) {
    const amounts = row.partOverpayments;
    if (amounts.every((a) => a <= 0)) continue;
    const at = { year: row.year, month: row.month };
    if (monthIndex(at) > lastCharge) {
      after = { from: at, parts: amounts.flatMap((a, i) => (a > 0 ? [i] : [])) };
      break;
    }
    const last = runs.at(-1);
    if (last && monthIndex(last.to) + 1 === monthIndex(at) && sameAmounts(last.amounts, amounts)) {
      last.to = at;
      last.months += 1;
    } else {
      const paid = amounts.flatMap((a, i) => (a > 0 ? [i] : []));
      const rate = (i: number) => (parts[i] ? rateAt(scenario, parts[i], t) : 0);
      runs.push({ from: at, to: at, months: 1, amounts: amounts.slice(), parts: paid.sort((a, b) => rate(b) - rate(a) || a - b) });
    }
  }
  return { runs, after };
}
