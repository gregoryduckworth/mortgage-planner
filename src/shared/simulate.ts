import { rateAt } from "./rates.js";
import { DEFAULT_ALLOWANCE, termLength, type Scenario } from "./schema.js";

export interface MonthRow {
  /** Calendar year and month (1–12) of this payment. */
  year: number;
  month: number;
  opening: number;
  interest: number;
  /** Regular payments, including any payment redirected from cleared parts. */
  payment: number;
  overpayment: number;
  closing: number;
  partBalances: number[];
  /**
   * What each part received beyond its own monthly payment: overpayments, and with "redirect" the
   * payments moved from parts already paid off. Lenders count both against an overpayment allowance.
   */
  partOverpaid: number[];
  /** The planned overpayments each part received this month, without moved or kept payments. */
  partOverpayments: number[];
  /** Each part's own monthly payment this month (0 once it's paid off), as the lender sets it. */
  partPayments: number[];
  /** Each part's interest rate this month. */
  partRates: number[];
  /** The interest each part was charged this month. */
  partInterest: number[];
}

export interface YearRow {
  year: number;
  opening: number;
  interest: number;
  payment: number;
  overpayment: number;
  closing: number;
  partBalances: number[];
}

export interface SimulationResult {
  months: MonthRow[];
  years: YearRow[];
  /** Calendar month of the final payment, or null if the mortgage isn't cleared within its terms. */
  payoff: { year: number; month: number } | null;
  totalInterest: number;
  totalPaid: number;
  totalOverpaid: number;
  /** Sum of every part's monthly payment in the first month with anything owed. */
  startingMonthlyPayment: number;
  /** Each part's first payment, counted from the scenario's first (0); later for a part that starts later. */
  partStarts: number[];
  /** What each part owes before the first payment: nothing yet for a part that starts later. */
  startingBalances: number[];
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** Level monthly payment that clears `balance` over `months` at `annualRate`, rounded to the penny. */
export function monthlyPayment(balance: number, annualRate: number, months: number): number {
  if (balance <= 0 || months <= 0) return 0;
  const r = annualRate / 12;
  if (r === 0) return round2(balance / months);
  return round2((balance * r) / (1 - (1 + r) ** -months));
}

/**
 * Spread `amount` over the parts in proportion to `weights`. A part never goes below zero: what it
 * can't take is shared between the others. Rounding pennies go to the part with the largest weight.
 */
function proportional(amount: number, balances: number[], weights: number[]): number[] {
  const applied = balances.map(() => 0);
  let open = balances.map((_, i) => i).filter((i) => (balances[i] ?? 0) > 0 && (weights[i] ?? 0) > 0);
  let left = round2(amount);
  while (left > 0 && open.length > 0) {
    const total = open.reduce((sum, i) => sum + (weights[i] ?? 0), 0);
    const shares = new Map(open.map((i) => [i, round2((left * (weights[i] ?? 0)) / total)]));
    const largest = open.reduce((best, i) => ((weights[i] ?? 0) > (weights[best] ?? 0) ? i : best));
    shares.set(largest, round2((shares.get(largest) ?? 0) + left - [...shares.values()].reduce((sum, x) => sum + x, 0)));
    for (const i of open) applied[i] = round2((applied[i] ?? 0) + Math.min(shares.get(i) ?? 0, round2((balances[i] ?? 0) - (applied[i] ?? 0))));
    left = round2(amount - applied.reduce((sum, x) => sum + x, 0));
    open = open.filter((i) => (applied[i] ?? 0) < (balances[i] ?? 0));
  }
  return applied;
}

/**
 * Spread `amount` over the parts still owing: highest current rate first (ties keep part order),
 * or in proportion to each part's balance or monthly payment. Never takes a part below zero;
 * returns what each part receives.
 */
/**
 * How much more each part can be overpaid this year without an early repayment charge: `perPart`
 * for each part (Infinity where no charge applies), and `shared` across all charged parts when the
 * allowance is counted for the whole mortgage (Infinity otherwise).
 */
interface Room {
  charged: boolean[];
  perPart: number[];
  shared: number;
}

/**
 * Highest rate first, but a part with a charge takes no more than its room in the allowance; what's
 * left goes on to the next part. If every part is full, the rest goes highest rate first anyway.
 */
function allocateWithinAllowance(amount: number, balances: number[], rates: number[], room: Room): number[] {
  const applied = balances.map(() => 0);
  const order = balances.map((_, i) => i).sort((a, b) => (rates[b] ?? 0) - (rates[a] ?? 0) || a - b);
  let left = round2(amount);
  let shared = room.shared;
  for (const i of order) {
    let space = balances[i] ?? 0;
    if (room.charged[i]) space = Math.min(space, room.perPart[i] ?? Infinity, shared);
    const take = round2(Math.max(0, Math.min(space, left)));
    applied[i] = take;
    left = round2(left - take);
    if (room.charged[i]) shared -= take;
  }
  for (const i of order) {
    if (left <= 0) break;
    const take = round2(Math.min((balances[i] ?? 0) - (applied[i] ?? 0), left));
    applied[i] = round2((applied[i] ?? 0) + take);
    left = round2(left - take);
  }
  return applied;
}

function allocate(
  amount: number,
  balances: number[],
  rates: number[],
  payments: number[],
  strategy: Scenario["allocation"],
  room?: Room,
): number[] {
  const total = balances.reduce((sum, b) => sum + b, 0);
  if (amount <= 0 || total <= 0) return balances.map(() => 0);
  if (amount >= total) return balances.slice();
  if (strategy === "within-allowance" && room) return allocateWithinAllowance(amount, balances, rates, room);
  if (strategy === "by-balance") return proportional(amount, balances, balances);
  if (strategy === "by-payment") {
    const weights = balances.map((b, i) => (b > 0 ? (payments[i] ?? 0) : 0));
    // Parts whose payments are all zero (say, a 0% part with nothing due) fall back to balances.
    return proportional(amount, balances, weights.some((w) => w > 0) ? weights : balances);
  }

  const applied = balances.map(() => 0);
  const order = balances.map((_, i) => i).sort((a, b) => (rates[b] ?? 0) - (rates[a] ?? 0) || a - b);
  let left = amount;
  for (const i of order) {
    const take = Math.min(balances[i] ?? 0, left);
    applied[i] = take;
    left -= take;
    if (left <= 0) break;
  }
  return applied;
}

/** Total overpaid in a calendar month across all of the scenario's overpayments. */
export function overpaymentFor(scenario: Scenario, year: number, month: number): number {
  const at = year * 12 + month;
  const total = scenario.overpayments.reduce((sum, o) => {
    const from = o.fromYear * 12 + o.fromMonth;
    const paid =
      o.frequency === "monthly"
        ? at >= from && at <= o.toYear * 12 + o.toMonth
        : o.frequency === "yearly"
          ? month === o.fromMonth && year >= o.fromYear && year <= o.toYear
          : at === from;
    return paid ? sum + o.amount : sum;
  }, 0);
  return round2(total);
}

/**
 * Month-by-month repayment schedule for a scenario. Interest is charged monthly on each part's
 * balance and rounded to the penny; each part pays its level payment (recalculated over the
 * remaining term when its rate changes); overpayments, and with "redirect" the payments of
 * cleared parts, go to the parts chosen by the scenario's allocation.
 */
export function simulate(scenario: Scenario): SimulationResult {
  const parts = scenario.parts.filter((p) => p.amount > 0);
  const termMonths = parts.map(termLength);
  // A part that starts later is borrowed at its first payment, and its term runs from then.
  const starts = parts.map((p) => p.startsAfter ?? 0);
  /** The payment after each part's last: its start plus its term. */
  const ends = parts.map((_, i) => (starts[i] ?? 0) + (termMonths[i] ?? 0));
  const horizon = Math.max(0, ...ends);

  const balances = parts.map((p, i) => (starts[i] === 0 ? p.amount : 0));
  const startingBalances = balances.slice();
  const rates = parts.map((p) => rateAt(scenario, p, 0));
  const payments = parts.map((p, i) => (starts[i] === 0 ? monthlyPayment(p.amount, rates[i] ?? 0, termMonths[i] ?? 0) : 0));
  // The monthly payment once there's anything to pay: from the first payment, or when the first part starts.
  const firstStart = starts.length ? Math.min(...starts) : 0;
  const startingMonthlyPayment = round2(
    parts.reduce((sum, p, i) => (starts[i] === firstStart ? sum + monthlyPayment(p.amount, rateAt(scenario, p, firstStart), termMonths[i] ?? 0) : sum), 0),
  );
  /** Each part's payment as the lender works it out; `payments` is what's paid, which can be more with "keep". */
  const lenderPayments = payments.slice();
  const keepPaying = scenario.whenPaymentFalls === "keep";
  /**
   * With "redirect", the monthly total being paid. Until a part is paid off it follows the lenders'
   * payments, up or down. Once one is, it never drops: the cleared part's payment, and any fall in a
   * payment recalculated at a rate change, go to the parts still owing. It still rises if a rate
   * change makes the required payments add up to more.
   */
  let budget = round2(payments.reduce((s, p) => s + p, 0));

  const months: MonthRow[] = [];

  // For "within-allowance": what each part owed on 1 January (or at the start), and what's counted
  // against its allowance so far this year, as the allowance check counts it.
  const { share, basis } = scenario.overpaymentAllowance ?? DEFAULT_ALLOWANCE;
  const chargeApplies = (i: number, year: number, month: number) => {
    const erc = parts[i]?.earlyRepaymentCharge;
    return !!erc && year * 12 + month <= erc.untilYear * 12 + erc.untilMonth;
  };
  let allowanceYear = -1;
  let owedAtYearStart = balances.slice();
  let counted = parts.map(() => 0);
  let payoff: SimulationResult["payoff"] = null;

  for (let t = 0; t < horizon; t++) {
    const monthOfYear0 = scenario.startMonth - 1 + t;
    const year = scenario.startYear + Math.floor(monthOfYear0 / 12);
    const month = (monthOfYear0 % 12) + 1;
    if (year !== allowanceYear) {
      allowanceYear = year;
      owedAtYearStart = balances.slice();
      counted = parts.map(() => 0);
    }
    // A part that starts this month is borrowed now, with its payment over its whole term, and its
    // allowance this year is a share of what's borrowed. While other parts still owe, the monthly
    // total rises by its payment; if nothing else is owed, the total starts again from its payment.
    const anyClearedBefore = balances.some((b, i) => t > (starts[i] ?? 0) && b <= 0);
    const owingBefore = balances.some((b, i) => t > (starts[i] ?? 0) && b > 0);
    let freshStart = false;
    parts.forEach((part, i) => {
      if (t === 0 || t !== starts[i]) return;
      balances[i] = part.amount;
      rates[i] = rateAt(scenario, part, t);
      payments[i] = monthlyPayment(part.amount, rates[i] ?? 0, termMonths[i] ?? 0);
      lenderPayments[i] = payments[i] ?? 0;
      owedAtYearStart[i] = part.amount;
      if (anyClearedBefore && owingBefore) budget = round2(budget + (payments[i] ?? 0));
      if (!owingBefore) freshStart = true;
    });
    const opening = round2(balances.reduce((s, b) => s + b, 0));
    const charged = parts.map((_, i) => chargeApplies(i, year, month));
    const room = (): Room => ({
      charged,
      perPart: charged.map((c, i) => (c && basis === "per-part" ? Math.max(0, share * (owedAtYearStart[i] ?? 0) - (counted[i] ?? 0)) : Infinity)),
      shared:
        basis === "whole"
          ? Math.max(0, share * owedAtYearStart.reduce((s, b) => s + b, 0) - counted.reduce((s, c, i) => (charged[i] ? s + c : s), 0))
          : Infinity,
    });

    // When a part's rate changes (a rate change, the end of its deal, or a base rate change for a
    // tracker), the lender works its payment out again over the term left. With "keep", a payment
    // that would fall stays as it was, and what's paid above the lender's figure is an overpayment.
    parts.forEach((part, i) => {
      if (t <= (starts[i] ?? 0)) return;
      const newRate = rateAt(scenario, part, t);
      if (newRate === rates[i] && !part.rateChanges.some((c) => c.afterMonths === t)) return;
      rates[i] = newRate;
      if ((balances[i] ?? 0) <= 0) return;
      const fresh = monthlyPayment(balances[i] ?? 0, newRate, (ends[i] ?? 0) - t);
      lenderPayments[i] = fresh;
      payments[i] = keepPaying ? Math.max(fresh, payments[i] ?? 0) : fresh;
    });
    const required = round2(payments.reduce((s, p, i) => ((balances[i] ?? 0) > 0 ? s + p : s), 0));
    const anyCleared = balances.some((b, i) => t > (starts[i] ?? 0) && b <= 0);
    budget = anyCleared && !freshStart ? Math.max(budget, required) : required;

    const interest = balances.map((b, i) => round2(b * ((rates[i] ?? 0) / 12)));
    const owed = balances.map((b, i) => b + (interest[i] ?? 0));
    // The last payment of a part's term clears whatever is left, as a lender's final payment does,
    // so the pennies lost to rounding the level payment don't leave a balance behind.
    const paid = owed.map((o, i) => (t === (ends[i] ?? 0) - 1 ? o : Math.min(o, payments[i] ?? 0)));
    let remaining = owed.map((o, i) => o - (paid[i] ?? 0));
    // What's paid above the lender's payment because it was kept the same (not in a part's last month,
    // which clears whatever is left anyway). Lenders count it as an overpayment.
    const kept = paid.map((p, i) => (keepPaying && t !== (ends[i] ?? 0) - 1 ? round2(Math.max(0, p - (lenderPayments[i] ?? 0))) : 0));
    kept.forEach((k, i) => {
      if (charged[i]) counted[i] = (counted[i] ?? 0) + k;
    });

    let redirected = 0;
    let extra = balances.map(() => 0);
    if (scenario.whenPartClears === "redirect") {
      const spare = budget - paid.reduce((s, p) => s + p, 0);
      extra = allocate(round2(spare), remaining, rates, payments, scenario.allocation, room());
      extra.forEach((e, i) => {
        if (charged[i]) counted[i] = (counted[i] ?? 0) + e;
      });
      remaining = remaining.map((r, i) => r - (extra[i] ?? 0));
      redirected = extra.reduce((s, e) => s + e, 0);
    }

    const applied = allocate(overpaymentFor(scenario, year, month), remaining, rates, payments, scenario.allocation, room());
    applied.forEach((a, i) => {
      if (charged[i]) counted[i] = (counted[i] ?? 0) + a;
    });
    remaining.forEach((r, i) => {
      balances[i] = Math.max(0, round2(r - (applied[i] ?? 0)));
    });

    months.push({
      year,
      month,
      opening,
      interest: round2(interest.reduce((s, x) => s + x, 0)),
      payment: round2(paid.reduce((s, p) => s + p, 0) + redirected),
      overpayment: round2(applied.reduce((s, a) => s + a, 0)),
      closing: round2(balances.reduce((s, b) => s + b, 0)),
      partBalances: balances.slice(),
      partOverpaid: applied.map((a, i) => round2(a + (extra[i] ?? 0) + (kept[i] ?? 0))),
      partOverpayments: applied.map(round2),
      partPayments: payments.map((p, i) => ((owed[i] ?? 0) > 0 ? p : 0)),
      partRates: rates.slice(),
      partInterest: interest.slice(),
    });

    // Paid off once every part has started and nothing is owed.
    if (balances.every((b, i) => b <= 0 && t >= (starts[i] ?? 0))) {
      payoff = { year, month };
      break;
    }
  }

  return {
    months,
    years: toYears(months),
    payoff,
    totalInterest: round2(months.reduce((s, m) => s + m.interest, 0)),
    totalPaid: round2(months.reduce((s, m) => s + m.payment + m.overpayment, 0)),
    totalOverpaid: round2(months.reduce((s, m) => s + m.overpayment, 0)),
    startingMonthlyPayment,
    partStarts: starts,
    startingBalances,
  };
}

function toYears(months: MonthRow[]): YearRow[] {
  const years = new Map<number, YearRow>();
  for (const { partOverpaid: _, partOverpayments: _o, partPayments: __, partRates: ___, partInterest: _i, month: ____, ...m } of months) {
    const row = years.get(m.year);
    if (!row) {
      years.set(m.year, { ...m, partBalances: m.partBalances.slice() });
      continue;
    }
    row.interest = round2(row.interest + m.interest);
    row.payment = round2(row.payment + m.payment);
    row.overpayment = round2(row.overpayment + m.overpayment);
    row.closing = m.closing;
    row.partBalances = m.partBalances.slice();
  }
  return [...years.values()];
}

/** The same scenario with no overpayments, for "what overpaying saves". */
export function withoutOverpayments(scenario: Scenario): Scenario {
  return { ...scenario, overpayments: [] };
}

/** A part paid off before the end of the mortgage, and what happens to the monthly payment then. */
export interface PartClearing {
  /** Index into the scenario's parts that have an amount. */
  part: number;
  year: number;
  month: number;
  /** Parts still owing afterwards, highest current rate first. */
  remaining: number[];
  /** Regular monthly total (excluding overpayments) the month before, and the month after. */
  paymentBefore: number;
  paymentAfter: number;
}

/**
 * Each part that's paid off while others still owe, in the order it happens. The part that clears
 * the mortgage itself isn't included: nothing is left to move its payment to.
 */
export function partClearings(scenario: Scenario, result: SimulationResult): PartClearing[] {
  const parts = scenario.parts.filter((p) => p.amount > 0);
  const clearings: PartClearing[] = [];
  parts.forEach((_, i) => {
    const at = paidOffIndex(result, i);
    const row = result.months[at];
    if (!row || row.partBalances.every((b) => b <= 0)) return;
    const remaining = row.partBalances
      .map((b, j) => ({ b, j }))
      .filter(({ b }) => b > 0)
      .map(({ j }) => j)
      .sort((a, b) => rateAt(scenario, parts[b]!, at + 1) - rateAt(scenario, parts[a]!, at + 1) || a - b);
    clearings.push({
      part: i,
      year: row.year,
      month: row.month,
      remaining,
      paymentBefore: (result.months[at - 1] ?? row).payment,
      paymentAfter: (result.months[at + 1] ?? row).payment,
    });
  });
  return clearings.sort((a, b) => a.year * 12 + a.month - (b.year * 12 + b.month) || a.part - b.part);
}

/** The payment that pays off the part at `index` (among the parts with an amount), or -1 if none does. */
export const paidOffIndex = (result: SimulationResult, index: number): number =>
  result.months.findIndex((m, t) => t >= (result.partStarts[index] ?? 0) && (m.partBalances[index] ?? 0) <= 0);

/** The first payment with anything owed, counted from the scenario's first (0): later if every part starts later. */
export const firstOwed = (result: SimulationResult): number => (result.partStarts.length ? Math.min(...result.partStarts) : 0);
