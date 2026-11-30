import { DEFAULT_ALLOWANCE, type EarlyRepaymentCharge, type Part, type Scenario } from "./schema.js";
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
  /** The estimated early repayment charge on what's over, or null if a part's charge rates aren't set. */
  charge: number | null;
  /** What's over the allowance, month by month and part by part, with the charge rate then. */
  pieces: OverPiece[];
}

/** Part of what's over the allowance: paid to one part in one month. */
export interface OverPiece {
  year: number;
  month: number;
  /** Index into the scenario's parts that have an amount. */
  part: number;
  amount: number;
  /** The charge rate that month, or null if the part's rates aren't set. */
  rate: number | null;
}

/** One year of a deal's early repayment charge: its rate, and the last month it covers. */
export interface ChargeYear {
  rate: number;
  untilMonth: number;
  untilYear: number;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;
const monthIndex = (year: number, month: number): number => year * 12 + month - 1;

/**
 * A charge's yearly rates with the month each one ends, first year first. Years are counted back
 * from when the charge ends, so the last rate covers the final 12 months. A single rate covers the
 * whole time, ending when the charge does.
 */
export function chargeYears(erc: EarlyRepaymentCharge): ChargeYear[] {
  const rates = erc.rates ?? [];
  const end = monthIndex(erc.untilYear, erc.untilMonth);
  return rates.map((rate, i) => {
    const until = end - (rates.length - 1 - i) * 12;
    return { rate, untilMonth: (until % 12) + 1, untilYear: Math.floor(until / 12) };
  });
}

/** The typical charge with `yearsLeft` years of the charge left (1 in its final year): 1% a year, up to 5%. */
const typicalRate = (yearsLeft: number): number => Math.min(5, yearsLeft) / 100;

/**
 * The typical charge's rate for each year of it from a month on (the first payment), first year
 * first, counted back from when it ends: say 3%, 2%, 1% with three years left. Empty if it's ended.
 */
export function typicalRates(erc: EarlyRepaymentCharge, fromYear: number, fromMonth: number): number[] {
  const gap = monthIndex(erc.untilYear, erc.untilMonth) - monthIndex(fromYear, fromMonth);
  const years = gap >= 0 ? Math.floor(gap / 12) + 1 : 0;
  return Array.from({ length: years }, (_, i) => typicalRate(years - i));
}

/**
 * The charge rate on overpaying beyond the allowance in a month, or null if there's no charge then
 * or its rates aren't set. Months before the first year counted use the first year's rate.
 */
export function chargeRateAt(erc: EarlyRepaymentCharge | undefined, year: number, month: number): number | null {
  if (!erc) return null;
  const at = monthIndex(year, month);
  const end = monthIndex(erc.untilYear, erc.untilMonth);
  if (at > end) return null;
  const yearsBeforeEnd = Math.floor((end - at) / 12);
  if (erc.typical) return typicalRate(yearsBeforeEnd + 1);
  if (!erc.rates?.length) return null;
  return erc.rates[Math.max(0, erc.rates.length - 1 - yearsBeforeEnd)] ?? null;
}

const chargeApplies = (part: Part | undefined, year: number, month: number): boolean => {
  const erc = part?.earlyRepaymentCharge;
  return !!erc && monthIndex(year, month) <= monthIndex(erc.untilYear, erc.untilMonth);
};

/**
 * Each year a planned overpayment goes over the yearly allowance while a part has an early
 * repayment charge. The allowance is a share of what's owed on 1 January, for each part on its own
 * or for the whole mortgage. Only what's paid to a part while its charge applies counts.
 *
 * The charge is estimated month by month: once the year's overpayments pass the allowance, each
 * further pound is charged at the rate for the month it's paid in. Counted for the whole mortgage,
 * what's over in a month is shared between the parts paid that month, each at its own rate.
 */
export function allowanceBreaches(scenario: Scenario, result: SimulationResult): AllowanceBreach[] {
  const parts = scenario.parts.filter((p) => p.amount > 0);
  if (!parts.some((p) => p.earlyRepaymentCharge)) return [];
  const { share, basis } = scenario.overpaymentAllowance ?? DEFAULT_ALLOWANCE;

  const breaches: AllowanceBreach[] = [];
  let first = 0;
  while (first < result.months.length) {
    const year = result.months[first]!.year;
    let end = first;
    while (end < result.months.length && result.months[end]!.year === year) end++;
    const months = result.months.slice(first, end);
    const owedAtStart = first === 0 ? parts.map((p) => p.amount) : result.months[first - 1]!.partBalances;

    /** What each counted part was overpaid each month while its charge applied (0 otherwise). */
    const paid = (i: number) => months.map((m) => (chargeApplies(parts[i], m.year, m.month) ? (m.partOverpaid[i] ?? 0) : 0));
    const groups =
      basis === "per-part"
        ? parts.map((_, i) => ({ part: i as number | null, members: [i], owed: owedAtStart[i] ?? 0 }))
        : [{ part: null, members: parts.map((_, i) => i), owed: owedAtStart.reduce((sum, b) => sum + b, 0) }];

    for (const group of groups) {
      const members = group.members.filter((i) => months.some((m) => chargeApplies(parts[i], m.year, m.month)));
      if (members.length === 0) continue;
      const allowance = round2(group.owed * share);
      const byMember = members.map(paid);

      let running = 0;
      let charge: number | null = 0;
      const pieces: OverPiece[] = [];
      months.forEach((m, k) => {
        const thisMonth = byMember.reduce((sum, list) => sum + (list[k] ?? 0), 0);
        const over = Math.max(0, running + thisMonth - Math.max(allowance, running));
        running += thisMonth;
        if (over <= 0) return;
        members.forEach((i, j) => {
          const amount = byMember[j]?.[k] ?? 0;
          if (amount <= 0) return;
          const rate = chargeRateAt(parts[i]?.earlyRepaymentCharge, m.year, m.month);
          const share = (over * amount) / thisMonth;
          pieces.push({ year: m.year, month: m.month, part: i, amount: round2(share), rate });
          if (charge !== null) charge = rate === null ? null : charge + share * rate;
        });
      });

      const over = round2(running - allowance);
      if (over > 0) {
        breaches.push({
          year,
          part: group.part,
          owedAtStart: round2(group.owed),
          allowance,
          overpaid: round2(running),
          over,
          charge: charge === null ? null : round2(charge),
          pieces,
        });
      }
    }
    first = end;
  }
  return breaches;
}
