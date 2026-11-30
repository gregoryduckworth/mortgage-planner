import { z } from "zod";

/** A new interest rate for a part, starting after a number of monthly payments (e.g. when a fixed rate ends). */
export const RateChangeSchema = z.object({
  id: z.string(),
  afterMonths: z.number().int().positive(),
  annualRate: z.number().min(0).max(1),
});

const Month = z.number().int().min(1).max(12);

export const PartSchema = z.object({
  id: z.string(),
  name: z.string(),
  amount: z.number().nonnegative(),
  /** The rate of a fixed deal (and of a part saved before rate types were added). */
  annualRate: z.number().min(0).max(1),
  /**
   * How the rate is set until the deal ends: "fixed" at annualRate, "tracker" at the base rate plus
   * `margin`, or "variable" at the lender's standard variable rate (SVR) less `margin`. Fixed if not set.
   */
  rateType: z.enum(["fixed", "tracker", "variable"]).optional(),
  margin: z.number().min(0).max(1).optional(),
  /** The last month of the deal; from the month after, the part pays the SVR. The deal lasts the whole term if not set. */
  dealEnd: z.object({ month: Month, year: z.number().int() }).optional(),
  /** The term left at the first payment: whole years, plus `termMonths` (0 to 11) if it isn't whole years. */
  termYears: z.number().int().min(0).max(50),
  termMonths: z.number().int().min(0).max(11).optional(),
  rateChanges: z.array(RateChangeSchema),
  /**
   * The payments before the part's first, for a part that starts after the scenario's first payment:
   * it owes nothing until then, when `amount` is borrowed, and its term runs from then.
   */
  startsAfter: z.number().int().min(0).optional(),
  /**
   * When the part's payments started, for a mortgage that began before the first payment here, and
   * the term it was taken over. Once that term is entered, the part's termYears/termMonths are worked
   * out from them; until then, the term left stays as entered.
   */
  started: z
    .object({
      month: Month,
      year: z.number().int(),
      termYears: z.number().int().min(0).max(50).optional(),
      termMonths: z.number().int().min(0).max(11).optional(),
    })
    .optional(),
  /**
   * The last month in which overpaying more than the yearly allowance costs an early repayment
   * charge, usually the end of a fixed or tracker deal. No charge applies if it isn't set.
   */
  earlyRepaymentCharge: z
    .object({
      untilMonth: Month,
      untilYear: z.number().int(),
      /**
       * The charge, as a share of what's overpaid beyond the allowance. One rate applies throughout;
       * several are one for each year of the deal, first year first, counted back from the end
       * (the last covers the 12 months up to untilMonth/untilYear). Left out when not known.
       */
      rates: z.array(z.number().min(0).max(1)).min(1).max(10).optional(),
      /**
       * Charged at the typical rates instead: 1% in the charge's final year and 1% more for each year
       * before it, up to 5%. Any rates entered are kept for switching back.
       */
      typical: z.boolean().optional(),
      /** Ends when the part's deal ends, so untilMonth/untilYear follow the deal's end date. */
      withDeal: z.boolean().optional(),
      /**
       * When the deal started. If set, `rates` are counted from it, a year at a time, rather than back
       * from untilMonth/untilYear, so a deal that isn't whole years has a short final year.
       */
      fromMonth: Month.optional(),
      fromYear: z.number().int().optional(),
    })
    .optional(),
}).refine((p) => termLength(p) > 0, { message: "A part's term must be at least a month", path: ["termMonths"] });

/** A part's term in months. */
export const termLength = (part: { termYears: number; termMonths?: number | undefined }): number => part.termYears * 12 + (part.termMonths ?? 0);

/**
 * An extra payment of `amount`, made:
 * - "monthly": every month from fromMonth/fromYear to toMonth/toYear inclusive;
 * - "yearly": in fromMonth of every year from fromYear to toYear inclusive (toMonth unused);
 * - "one-off": once, in fromMonth/fromYear (toMonth and toYear unused).
 * Unused fields are kept so switching type doesn't lose what was entered.
 */
export const OverpaymentSchema = z.object({
  id: z.string(),
  frequency: z.enum(["monthly", "yearly", "one-off"]),
  amount: z.number().nonnegative(),
  fromMonth: Month,
  fromYear: z.number().int(),
  toMonth: Month,
  toYear: z.number().int(),
});

/** A new base rate from a calendar month on. */
export const BaseRateChangeSchema = z.object({
  id: z.string(),
  fromMonth: Month,
  fromYear: z.number().int(),
  rate: z.number().min(0).max(1),
});

/**
 * The yearly overpayment allowance: `share` of what's owed on 1 January, counted for each part on
 * its own ("per-part") or for the whole mortgage ("whole"). Lenders differ, so it's a setting.
 */
export const OverpaymentAllowanceSchema = z.object({
  share: z.number().min(0).max(1),
  basis: z.enum(["per-part", "whole"]),
});

export const DEFAULT_ALLOWANCE: OverpaymentAllowance = { share: 0.1, basis: "per-part" };

export const ScenarioSchema = z.object({
  id: z.string(),
  name: z.string(),
  /** Fixed chart colour for this scenario, so it keeps its colour whatever else is compared. */
  colorSlot: z.number().int().min(0).max(7),
  startYear: z.number().int().min(1900).max(2200),
  startMonth: z.number().int().min(1).max(12),
  parts: z.array(PartSchema),
  overpayments: z.array(OverpaymentSchema),
  /**
   * Which parts overpayments (and redirected payments) pay down: the highest rate first, or every
   * part in proportion to its balance or to its monthly payment (how many lenders split an
   * overpayment you don't direct), or the highest rate first while keeping each part with an early
   * repayment charge within its yearly allowance ("within-allowance").
   */
  allocation: z.enum(["highest-rate-first", "by-balance", "by-payment", "within-allowance"]),
  /** "redirect": a cleared part's payment keeps going to the other parts. "stop": it stops. */
  whenPartClears: z.enum(["redirect", "stop"]),
  /**
   * When a rate change (or a deal ending) would lower a part's payment: "lower" pays the lender's new
   * payment, as happens unless you ask; "keep" keeps paying the same, the extra coming off what's owed.
   * "lower" if not set.
   */
  whenPaymentFalls: z.enum(["keep", "lower"]).optional(),
  /** How much can be overpaid each year without a charge, while a part has an early repayment charge. */
  overpaymentAllowance: OverpaymentAllowanceSchema.optional(),
  /** The lender's standard variable rate, paid after a deal ends and the base of a variable deal. */
  svr: z.number().min(0).max(1).optional(),
  /** The Bank of England base rate that tracker deals follow, and how it's expected to change. */
  baseRate: z.number().min(0).max(1).optional(),
  baseRateChanges: z.array(BaseRateChangeSchema).optional(),
});

export const ScenarioFileSchema = z.object({
  version: z.literal(2),
  scenarios: z.array(ScenarioSchema),
  compared: z.array(z.string()),
});

/**
 * Version 1 kept a yearly amount per overpayment and one timing for the whole scenario:
 * "year-end" paid it in December, "monthly" spread it as a twelfth each month.
 */
const V1OverpaymentSchema = z.object({ id: z.string(), fromYear: z.number().int(), toYear: z.number().int(), amountPerYear: z.number().nonnegative() });
const V1FileSchema = z.object({
  version: z.literal(1),
  scenarios: z.array(
    z.looseObject({ overpayments: z.array(V1OverpaymentSchema), overpaymentTiming: z.enum(["year-end", "monthly"]) }),
  ),
  compared: z.array(z.string()),
});

function fromV1(file: z.infer<typeof V1FileSchema>): unknown {
  return {
    ...file,
    version: 2,
    scenarios: file.scenarios.map(({ overpaymentTiming, overpayments, ...rest }) => ({
      ...rest,
      overpayments: overpayments.map((o): Overpayment =>
        overpaymentTiming === "monthly"
          ? { id: o.id, frequency: "monthly", amount: Math.round((o.amountPerYear / 12) * 100) / 100, fromMonth: 1, fromYear: o.fromYear, toMonth: 12, toYear: o.toYear }
          : { id: o.id, frequency: "yearly", amount: o.amountPerYear, fromMonth: 12, fromYear: o.fromYear, toMonth: 12, toYear: o.toYear },
      ),
    })),
  };
}

/** Parses a saved scenarios file, upgrading older versions to the current one. */
export function parseScenarioFile(raw: unknown): ScenarioFile {
  const v1 = V1FileSchema.safeParse(raw);
  return ScenarioFileSchema.parse(v1.success ? fromV1(v1.data) : raw);
}

export type RateChange = z.infer<typeof RateChangeSchema>;
export type BaseRateChange = z.infer<typeof BaseRateChangeSchema>;
export type Part = z.infer<typeof PartSchema>;
export type EarlyRepaymentCharge = NonNullable<Part["earlyRepaymentCharge"]>;
export type Overpayment = z.infer<typeof OverpaymentSchema>;
export type OverpaymentAllowance = z.infer<typeof OverpaymentAllowanceSchema>;
export type Scenario = z.infer<typeof ScenarioSchema>;
export type ScenarioFile = z.infer<typeof ScenarioFileSchema>;
