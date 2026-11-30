import { z } from "zod";
import {
  BaseRateChangeSchema,
  OverpaymentAllowanceSchema,
  OverpaymentSchema,
  parseScenarioFile,
  ScenarioSchema,
  termLength,
  type Part,
  type Scenario,
  type ScenarioFile,
} from "./schema.js";

/**
 * Plans as they're entered and saved. Each part needs only when its payments started, what's owed at
 * the scenario's first payment and its rate; its term, deal and early repayment charge come from the
 * scenario's settings unless the part says otherwise. `resolve` turns a plan into the Scenario the
 * calculations work on.
 */

const Month = z.number().int().min(1).max(12);
const Rate = z.number().min(0).max(1);
const MonthYearSchema = z.object({ month: Month, year: z.number().int().min(1900).max(2200) });

export const PlanPartSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** The month of the part's first payment. */
  started: MonthYearSchema,
  /** What's owed at the scenario's first payment, or for a part that starts after it, what's borrowed then. */
  amount: z.number().nonnegative(),
  /** A fixed deal's rate. */
  annualRate: Rate,
  /** "tracker": the base rate plus `margin`; "variable": the SVR less `margin`. Fixed if not set. */
  rateType: z.enum(["fixed", "tracker", "variable"]).optional(),
  margin: Rate.optional(),
  /** The term it was taken over, in months, if not the scenario's usual term. */
  termMonths: z.number().int().min(1).max(600).optional(),
  /** How long its deal lasts from the start, in months, if not the scenario's usual deal; 0 if it lasts the whole term. */
  dealMonths: z.number().int().min(0).max(600).optional(),
  /**
   * Its early repayment charge, if not the scenario's usual one: typical, none, or a rate for each
   * year of the deal from the start, first year first.
   */
  charge: z.union([z.enum(["typical", "none"]), z.array(Rate).min(1).max(50)]).optional(),
});

export const PlanSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Fixed chart colour for this scenario, so it keeps its colour whatever else is compared. */
  colorSlot: z.number().int().min(0).max(7),
  /** The scenario's first payment: what each part owes is at this month, and the plan runs from it. */
  startYear: z.number().int().min(1900).max(2200),
  startMonth: Month,
  parts: z.array(PlanPartSchema),
  overpayments: z.array(OverpaymentSchema),
  allocation: ScenarioSchema.shape.allocation,
  overpaymentAllowance: OverpaymentAllowanceSchema.optional(),
  /** The usual term a part is taken over, from when its payments started. */
  termYears: z.number().int().min(1).max(50),
  /** The usual deal length from a part's start; 0 if deals last the whole term. */
  dealYears: z.number().int().min(0).max(50),
  /** The usual early repayment charge while a deal lasts. */
  charge: z.enum(["typical", "none"]),
  /** When a deal ends: revert to the lender's SVR, or remortgage onto a new rate for the rest of the term. */
  afterDeal: z.enum(["svr", "remortgage"]),
  remortgageRate: Rate.optional(),
  /** The lender's standard variable rate, and the Bank of England base rate trackers follow. */
  svr: Rate.optional(),
  baseRate: Rate.optional(),
  baseRateChanges: z.array(BaseRateChangeSchema).optional(),
});

export const PlanFileSchema = z.object({
  version: z.literal(3),
  scenarios: z.array(PlanSchema),
  compared: z.array(z.string()),
});

export type PlanPart = z.infer<typeof PlanPartSchema>;
export type Plan = z.infer<typeof PlanSchema>;
export type PlanFile = z.infer<typeof PlanFileSchema>;
export type PartCharge = NonNullable<PlanPart["charge"]>;

export const DEFAULT_TERM_YEARS = 25;
export const DEFAULT_DEAL_YEARS = 5;
export const DEFAULT_REMORTGAGE_RATE = 0.045;
/** The longest term a part can have, in months. */
const MAX_TERM = 50 * 12;

/** The settings a new scenario starts with. */
export const DEFAULT_SETTINGS = {
  termYears: DEFAULT_TERM_YEARS,
  dealYears: DEFAULT_DEAL_YEARS,
  charge: "typical",
  afterDeal: "svr",
} as const satisfies Partial<Plan>;

interface MonthYear {
  year: number;
  month: number;
}

const index = (date: MonthYear): number => date.year * 12 + date.month - 1;
const fromIndex = (i: number): MonthYear => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });

/** The typical charge for a deal of `years` years, first year first: 1% in the final year and 1% more for each year before it, up to 5%. */
export const typicalCharge = (years: number): number[] => Array.from({ length: years }, (_, i) => Math.min(5, years - i) / 100);

/** What a part's start, its settings and the scenario's first payment come to. */
export interface PartTerms {
  /** The term it was taken over, in months. */
  original: number;
  /** Payments made before the scenario's first payment; 0 for a part that starts after it. */
  made: number;
  /** Payments here before the part's first, for a part that starts after the scenario's first payment; otherwise 0. */
  startsAfter: number;
  /** Months left at the scenario's first payment (or the whole term, for a part that starts later); under 1 if the term has ended. */
  left: number;
  /** The deal's length from the start in months, or null if it lasts the whole term. */
  dealLength: number | null;
  /** The deal's last month, or null if it lasts the whole term. */
  dealEnd: MonthYear | null;
  /** The early repayment charge for each year of the deal from the start, or null if there's none. */
  chargeRates: number[] | null;
  /** How the charge is set: typical, its own rates, or none. */
  chargeKind: "typical" | "rates" | "none";
  /** Whether the term ended before the scenario's first payment. */
  problem: "term-ended" | null;
}

/** The rate for each year of a deal lasting `years` years: the rates entered, any missing years typical. */
function chargeForYears(rates: number[], years: number): number[] {
  const typical = typicalCharge(years);
  return typical.map((rate, i) => rates[i] ?? rate);
}

export function partTerms(plan: Pick<Plan, "startYear" | "startMonth" | "termYears" | "dealYears" | "charge">, part: PlanPart): PartTerms {
  const original = part.termMonths ?? plan.termYears * 12;
  const sinceStart = index({ year: plan.startYear, month: plan.startMonth }) - index(part.started);
  const made = Math.max(sinceStart, 0);
  const startsAfter = Math.max(-sinceStart, 0);
  const left = original - made;
  const deal = part.dealMonths ?? plan.dealYears * 12;
  const dealLength = deal > 0 && deal < original ? deal : null;
  const dealEnd = dealLength === null ? null : fromIndex(index(part.started) + dealLength - 1);
  const charge = part.charge ?? plan.charge;
  const chargeKind = dealLength === null || charge === "none" ? "none" : charge === "typical" ? "typical" : "rates";
  const years = dealLength === null ? 0 : Math.ceil(dealLength / 12);
  const chargeRates = chargeKind === "none" ? null : chargeForYears(Array.isArray(charge) ? charge : [], years);
  const problem = left < 1 ? "term-ended" : null;
  return { original, made, startsAfter, left, dealLength, dealEnd, chargeRates, chargeKind, problem };
}

/** A part as the calculations take it: the term left at the first payment, when its deal ends, and its charge. */
export function resolvePart(plan: Plan, part: PlanPart): Part {
  const terms = partTerms(plan, part);
  const left = Math.min(Math.max(terms.left, 1), MAX_TERM);
  const resolved: Part = {
    id: part.id,
    name: part.name,
    amount: part.amount,
    annualRate: part.annualRate,
    rateType: part.rateType,
    margin: part.margin,
    termYears: Math.floor(left / 12),
    termMonths: left % 12,
    rateChanges: [],
    startsAfter: terms.startsAfter || undefined,
  };
  const end = terms.dealEnd;
  if (!end) return resolved;
  if (plan.afterDeal === "remortgage") {
    const rate = plan.remortgageRate ?? DEFAULT_REMORTGAGE_RATE;
    // The payments before the new rate; none if the deal ended before the first payment here.
    const afterMonths = index(end) + 1 - index({ year: plan.startYear, month: plan.startMonth });
    if (afterMonths <= 0) return { ...resolved, rateType: "fixed", annualRate: rate, margin: undefined };
    resolved.rateChanges = [{ id: `${part.id}-remortgage`, afterMonths, annualRate: rate }];
  } else {
    resolved.dealEnd = end;
  }
  if (terms.chargeRates) {
    resolved.earlyRepaymentCharge = {
      untilMonth: end.month,
      untilYear: end.year,
      rates: terms.chargeRates,
      fromMonth: part.started.month,
      fromYear: part.started.year,
    };
  }
  return resolved;
}

/** The scenario the calculations work on. A paid-off part's payment moves to the others, and a payment that falls is kept up. */
export function resolve(plan: Plan): Scenario {
  return {
    id: plan.id,
    name: plan.name,
    colorSlot: plan.colorSlot,
    startYear: plan.startYear,
    startMonth: plan.startMonth,
    parts: plan.parts.map((part) => resolvePart(plan, part)),
    overpayments: plan.overpayments,
    allocation: plan.allocation,
    whenPartClears: "redirect",
    whenPaymentFalls: "keep",
    overpaymentAllowance: plan.overpaymentAllowance,
    svr: plan.svr,
    baseRate: plan.baseRate,
    baseRateChanges: plan.baseRateChanges,
  };
}

/** The value most of `values` share, or `fallback` if there are none. The earliest wins a tie. */
function mostCommon(values: number[], fallback: number): number {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = fallback;
  let most = 0;
  for (const [v, n] of counts) {
    if (n > most) {
      best = v;
      most = n;
    }
  }
  return best;
}

/**
 * A part saved before parts had a start, as entered now. Its term left stays the same. Without a start
 * date, the start is taken as whole years before its deal (or charge) ends, one for each yearly charge
 * rate, so the charge's years line up as they did; failing that, the scenario's first payment.
 */
function fromLegacyPart(scenario: Scenario, part: Part) {
  const first = index({ year: scenario.startYear, month: scenario.startMonth });
  const erc = part.earlyRepaymentCharge;
  // A rate change stood for a remortgage: the deal ran until it.
  const change = [...part.rateChanges].sort((a, b) => a.afterMonths - b.afterMonths)[0];
  const endIndex = part.dealEnd
    ? index(part.dealEnd)
    : change
      ? first + change.afterMonths - 1
      : erc
        ? index({ year: erc.untilYear, month: erc.untilMonth })
        : null;
  let start = first;
  if (part.started) start = index(part.started);
  else if (endIndex !== null && endIndex >= first) {
    const years = erc?.rates && erc.rates.length > 1 && !erc.typical ? erc.rates.length : Math.ceil((endIndex - first + 1) / 12);
    start = Math.min(endIndex - years * 12 + 1, first);
  }
  const original = Math.min(Math.max(termLength(part) + first - start, 1), MAX_TERM);
  const dealMonths = endIndex === null ? 0 : Math.max(endIndex - start + 1, 1);
  const years = Math.ceil(dealMonths / 12);
  const charge: PartCharge =
    !erc || dealMonths === 0
      ? "none"
      : erc.typical || !erc.rates?.length
        ? "typical"
        : erc.rates.length === 1
          ? Array.from({ length: years }, () => erc.rates![0]!)
          : erc.rates.slice(-years);
  return {
    part: {
      id: part.id,
      name: part.name,
      started: fromIndex(start),
      amount: part.amount,
      annualRate: part.annualRate,
      rateType: part.rateType,
      margin: part.margin,
      termMonths: original,
      dealMonths,
      charge,
    } satisfies PlanPart,
    remortgageRate: change?.annualRate,
  };
}

/**
 * A scenario saved before parts had a start, with settings taken from its parts: the term and deal
 * length most of them have. A part that differs keeps its own. Rate changes become remortgaging at the
 * first one's rate when the deal ends.
 */
function fromLegacyScenario(scenario: Scenario): Plan {
  const converted = scenario.parts.map((p) => fromLegacyPart(scenario, p));
  const parts = converted.map((c) => c.part);
  const termYears = Math.min(Math.max(mostCommon(parts.map((p) => Math.round(p.termMonths / 12)), DEFAULT_TERM_YEARS), 1), 50);
  const deals = parts.filter((p) => p.dealMonths % 12 === 0).map((p) => p.dealMonths / 12);
  const dealYears = mostCommon(deals, DEFAULT_DEAL_YEARS);
  const remortgageRate = converted.find((c) => c.remortgageRate !== undefined)?.remortgageRate;
  return {
    id: scenario.id,
    name: scenario.name,
    colorSlot: scenario.colorSlot,
    startYear: scenario.startYear,
    startMonth: scenario.startMonth,
    parts: parts.map((p) => ({
      ...p,
      termMonths: p.termMonths === termYears * 12 ? undefined : p.termMonths,
      dealMonths: p.dealMonths === dealYears * 12 ? undefined : p.dealMonths,
      charge: p.charge === "typical" || (p.charge === "none" && p.dealMonths === 0) ? undefined : p.charge,
    })),
    overpayments: scenario.overpayments,
    allocation: scenario.allocation,
    overpaymentAllowance: scenario.overpaymentAllowance,
    termYears,
    dealYears,
    charge: "typical",
    afterDeal: remortgageRate === undefined ? "svr" : "remortgage",
    remortgageRate,
    svr: scenario.svr,
    baseRate: scenario.baseRate,
    baseRateChanges: scenario.baseRateChanges,
  };
}

export const fromLegacy = (file: ScenarioFile): PlanFile => ({
  version: 3,
  scenarios: file.scenarios.map(fromLegacyScenario),
  compared: file.compared,
});

/** Reads a saved plans file, converting one saved before parts had a start. */
export function parsePlanFile(raw: unknown): PlanFile {
  const version = typeof raw === "object" && raw !== null ? (raw as { version?: unknown }).version : undefined;
  return version === 3 ? PlanFileSchema.parse(raw) : fromLegacy(parseScenarioFile(raw));
}
