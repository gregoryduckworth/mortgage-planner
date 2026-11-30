import { describe, expect, it } from "vitest";
import { allowanceBreaches, chargeRateAt, chargeYears, typicalRates } from "../src/shared/allowance.js";
import type { Overpayment, Part, Scenario } from "../src/shared/schema.js";
import { simulate } from "../src/shared/simulate.js";

function part(overrides: Partial<Part> & Pick<Part, "amount">): Part {
  return { id: crypto.randomUUID(), name: "Part", annualRate: 0, termYears: 25, rateChanges: [], ...overrides };
}

function overpayment(overrides: Partial<Overpayment> = {}): Overpayment {
  return { id: crypto.randomUUID(), frequency: "one-off", amount: 12_000, fromMonth: 3, fromYear: 2026, toMonth: 3, toYear: 2026, ...overrides };
}

function scenario(overrides: Partial<Scenario> = {}): Scenario {
  return {
    id: "s",
    name: "Scenario",
    colorSlot: 0,
    startYear: 2026,
    startMonth: 1,
    parts: [],
    overpayments: [],
    allocation: "highest-rate-first",
    whenPartClears: "redirect",
    ...overrides,
  };
}

const charged = (untilMonth = 12, untilYear = 2030) => ({ earlyRepaymentCharge: { untilMonth, untilYear } });
const breachesOf = (s: Scenario) => allowanceBreaches(s, simulate(s));

describe("allowanceBreaches", () => {
  it("reports a year that overpays more than 10% of a part's 1 January balance", () => {
    const s = scenario({ parts: [part({ name: "A", amount: 100_000, ...charged() })], overpayments: [overpayment({ amount: 12_000 })] });

    expect(breachesOf(s)).toEqual([
      {
        year: 2026,
        part: 0,
        owedAtStart: 100_000,
        allowance: 10_000,
        overpaid: 12_000,
        over: 2_000,
        charge: null,
        pieces: [{ year: 2026, month: 3, part: 0, amount: 2_000, rate: null }],
      },
    ]);
  });

  it("reports nothing when the overpayment is within the allowance", () => {
    const s = scenario({ parts: [part({ amount: 100_000, ...charged() })], overpayments: [overpayment({ amount: 10_000 })] });

    expect(breachesOf(s)).toEqual([]);
  });

  it("ignores overpayments made after the charge ends", () => {
    const s = scenario({ parts: [part({ amount: 100_000, ...charged(2, 2026) })], overpayments: [overpayment({ fromMonth: 3 })] });

    expect(breachesOf(s)).toEqual([]);
  });

  it("reports nothing when no part has an early repayment charge", () => {
    const s = scenario({ parts: [part({ amount: 100_000 })], overpayments: [overpayment({ amount: 50_000 })] });

    expect(breachesOf(s)).toEqual([]);
  });

  it("uses the balance on 1 January, after the payments made the year before", () => {
    // From November 2026 at 0%, two £333.33 payments leave £99,333.34 owed on 1 January 2027.
    const s = scenario({
      startYear: 2026,
      startMonth: 11,
      parts: [part({ amount: 100_000, ...charged() })],
      overpayments: [overpayment({ amount: 10_000, fromMonth: 3, fromYear: 2027 })],
    });

    expect(breachesOf(s)).toMatchObject([{ year: 2027, owedAtStart: 99_333.34, allowance: 9_933.33, over: 66.67 }]);
  });

  it("uses the starting balance in a mortgage's first, part year", () => {
    const s = scenario({
      startMonth: 11,
      parts: [part({ amount: 100_000, ...charged() })],
      overpayments: [overpayment({ amount: 10_500, fromMonth: 12 })],
    });

    expect(breachesOf(s)).toMatchObject([{ year: 2026, owedAtStart: 100_000, over: 500 }]);
  });

  it.each([
    // £9,000 all goes to A (equal rates keep part order): over A's £5,000, within 10% of £100,000.
    { basis: "per-part" as const, expected: [{ year: 2026, part: 0, allowance: 5_000, overpaid: 9_000, over: 4_000 }] },
    { basis: "whole" as const, expected: [] },
  ])("counts the allowance for $basis", ({ basis, expected }) => {
    const s = scenario({
      parts: [part({ name: "A", amount: 50_000, ...charged() }), part({ name: "B", amount: 50_000 })],
      overpayments: [overpayment({ amount: 9_000 })],
      overpaymentAllowance: { share: 0.1, basis },
    });

    expect(breachesOf(s)).toMatchObject(expected);
  });

  it("uses the scenario's own allowance share", () => {
    const s = scenario({
      parts: [part({ amount: 100_000, ...charged() })],
      overpayments: [overpayment({ amount: 12_000 })],
      overpaymentAllowance: { share: 0.2, basis: "per-part" },
    });

    expect(breachesOf(s)).toEqual([]);
  });

  it.each([
    // At 0%: A clears after 12 months; B then gets A's £100 a month on top of its own £75, £1,200
    // in 2027, over 10% of the £8,100 B owes on 1 January 2027.
    { whenPartClears: "redirect" as const, expected: [{ year: 2027, part: 1, allowance: 810, overpaid: 1_200, over: 390 }] },
    { whenPartClears: "stop" as const, expected: [] },
  ])("counts a paid-off part's payment as an overpayment when it's moved ($whenPartClears)", ({ whenPartClears, expected }) => {
    const s = scenario({
      whenPartClears,
      parts: [part({ name: "A", amount: 1_200, termYears: 1 }), part({ name: "B", amount: 9_000, termYears: 10, ...charged(12, 2027) })],
    });

    expect(breachesOf(s)).toMatchObject(expected);
  });
});

describe("early repayment charge rates", () => {
  const erc = { untilMonth: 12, untilYear: 2028, rates: [0.05, 0.04, 0.03] };

  it("counts each year back from when the charge ends", () => {
    expect(chargeYears(erc)).toEqual([
      { rate: 0.05, untilMonth: 12, untilYear: 2026 },
      { rate: 0.04, untilMonth: 12, untilYear: 2027 },
      { rate: 0.03, untilMonth: 12, untilYear: 2028 },
    ]);
  });

  it.each([
    { year: 2026, month: 12, expected: 0.05 }, // the last month of the first year
    { year: 2027, month: 1, expected: 0.04 }, // the first month of the second
    { year: 2028, month: 12, expected: 0.03 }, // the last month with a charge
    { year: 2029, month: 1, expected: null }, // after the charge ends
    { year: 2020, month: 6, expected: 0.05 }, // before the years given: the first year's rate
  ])("charges $expected in $month/$year", ({ year, month, expected }) => {
    expect(chargeRateAt(erc, year, month)).toBe(expected);
  });

  it("uses a single rate throughout", () => {
    expect(chargeRateAt({ untilMonth: 12, untilYear: 2028, rates: [0.02] }, 2025, 3)).toBe(0.02);
  });

  it("has no rate when none is set", () => {
    expect(chargeRateAt({ untilMonth: 12, untilYear: 2028 }, 2026, 3)).toBeNull();
  });
});

describe("the typical early repayment charge", () => {
  const typical = { untilMonth: 12, untilYear: 2029, typical: true };

  it.each([
    { year: 2029, month: 6, expected: 0.01 }, // the final year
    { year: 2028, month: 12, expected: 0.02 }, // the year before
    { year: 2025, month: 12, expected: 0.05 }, // five years left
    { year: 2023, month: 6, expected: 0.05 }, // more than five years left: still 5%
    { year: 2030, month: 1, expected: null }, // after the charge ends
  ])("charges $expected in $month/$year", ({ year, month, expected }) => {
    expect(chargeRateAt(typical, year, month)).toBe(expected);
  });

  it("uses the typical rates over any rates entered", () => {
    expect(chargeRateAt({ ...typical, rates: [0.03] }, 2029, 6)).toBe(0.01);
  });

  it("lists a rate for each year from the first payment, counted back from the end", () => {
    // From January 2027, three years are left: 2027, 2028 and 2029.
    expect(typicalRates(typical, 2027, 1)).toEqual([0.03, 0.02, 0.01]);
  });

  it("lists nothing once the charge has ended", () => {
    expect(typicalRates(typical, 2030, 1)).toEqual([]);
  });
});

describe("allowanceBreaches, the estimated charge", () => {
  it("charges the rate on what's over the allowance", () => {
    const s = scenario({
      parts: [part({ amount: 100_000, earlyRepaymentCharge: { untilMonth: 12, untilYear: 2030, rates: [0.05] } })],
      overpayments: [overpayment({ amount: 12_000 })],
    });

    expect(breachesOf(s)).toMatchObject([{ over: 2_000, charge: 100 }]);
  });

  it("charges the rate for the month the allowance is passed", () => {
    // The charge's second (3%) year runs July 2026 to June 2027. £8,000 in March is within the
    // £10,000 allowance; £2,000 of September's £4,000 goes over it, at 3%.
    const s = scenario({
      parts: [part({ amount: 100_000, earlyRepaymentCharge: { untilMonth: 6, untilYear: 2027, rates: [0.05, 0.03] } })],
      overpayments: [overpayment({ amount: 8_000, fromMonth: 3 }), overpayment({ amount: 4_000, fromMonth: 9 })],
    });

    expect(breachesOf(s)).toMatchObject([{ over: 2_000, charge: 60 }]);
  });

  it("shares what's over between parts at their own rates, counted for the whole mortgage", () => {
    // At 0% and equal balances, £12,000 split by balance is £6,000 each; £2,000 is over the £10,000
    // allowance, half at A's 5% and half at B's 2%.
    const s = scenario({
      allocation: "by-balance",
      parts: [
        part({ name: "A", amount: 50_000, earlyRepaymentCharge: { untilMonth: 12, untilYear: 2030, rates: [0.05] } }),
        part({ name: "B", amount: 50_000, earlyRepaymentCharge: { untilMonth: 12, untilYear: 2030, rates: [0.02] } }),
      ],
      overpayments: [overpayment({ amount: 12_000 })],
      overpaymentAllowance: { share: 0.1, basis: "whole" },
    });

    expect(breachesOf(s)).toMatchObject([{ part: null, over: 2_000, charge: 70 }]);
  });
});
