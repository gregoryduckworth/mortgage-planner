import { DEFAULT_ALLOWANCE, type Part, type Scenario } from "./schema.js";
import type { SimulationResult } from "./simulate.js";

/** A calendar year in which more is overpaid than the allowance lets you pay without a charge. */
export interface AllowanceBreach {
  year: number;
  /** Index into the scenario's parts that have an amount, or null when counted for the whole mortgage. */
  part: number | null;
  /** What was owed on 1 January (or when the mortgage started, in its first year). */
  owedAtStart: number;
  allowance: number;
  /** Overpaid while the charge applied, including payments moved from parts already paid off. */
  overpaid: number;
  over: number;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

const chargeApplies = (part: Part | undefined, year: number, month: number): boolean => {
  const erc = part?.earlyRepaymentCharge;
  return !!erc && year * 12 + month <= erc.untilYear * 12 + erc.untilMonth;
};

/**
 * Each year a planned overpayment goes over the yearly allowance while a part has an early
 * repayment charge. The allowance is a share of what's owed on 1 January, for each part on its own
 * or for the whole mortgage. Only what's paid to a part while its charge applies counts.
 */
export function allowanceBreaches(scenario: Scenario, result: SimulationResult): AllowanceBreach[] {
  const parts = scenario.parts.filter((p) => p.amount > 0);
  if (!parts.some((p) => p.earlyRepaymentCharge)) return [];
  const { share, basis } = scenario.overpaymentAllowance ?? DEFAULT_ALLOWANCE;

  const breaches: AllowanceBreach[] = [];
  const check = (year: number, part: number | null, owedAtStart: number, overpaid: number) => {
    const allowance = round2(owedAtStart * share);
    const over = round2(overpaid - allowance);
    if (over > 0) breaches.push({ year, part, owedAtStart: round2(owedAtStart), allowance, overpaid: round2(overpaid), over });
  };

  let first = 0;
  while (first < result.months.length) {
    const year = result.months[first]!.year;
    let end = first;
    while (end < result.months.length && result.months[end]!.year === year) end++;
    const months = result.months.slice(first, end);
    const owedAtStart = first === 0 ? parts.map((p) => p.amount) : result.months[first - 1]!.partBalances;

    const charged = parts.map((p) => months.some((m) => chargeApplies(p, m.year, m.month)));
    const overpaid = parts.map((p, i) =>
      months.reduce((sum, m) => (chargeApplies(p, m.year, m.month) ? sum + (m.partOverpaid[i] ?? 0) : sum), 0),
    );

    if (basis === "per-part") {
      parts.forEach((_, i) => {
        if (charged[i]) check(year, i, owedAtStart[i] ?? 0, overpaid[i] ?? 0);
      });
    } else if (charged.some(Boolean)) {
      check(year, null, owedAtStart.reduce((sum, b) => sum + b, 0), overpaid.reduce((sum, x) => sum + x, 0));
    }
    first = end;
  }
  return breaches;
}
