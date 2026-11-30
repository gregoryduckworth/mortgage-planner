import { describe, expect, it } from "vitest";
import { chargeRateAt } from "../src/shared/allowance.js";
import { DEFAULT_SETTINGS, fromLegacy, parsePlanFile, partTerms, resolve, resolvePart, typicalCharge, type Plan, type PlanPart } from "../src/shared/plan.js";
import type { Part, Scenario, ScenarioFile } from "../src/shared/schema.js";

/** A plan whose first payment is in March 2028, with the usual settings: 25-year terms and 5-year deals. */
function plan(overrides: Partial<Plan> = {}): Plan {
  return {
    id: "s",
    name: "Scenario",
    colorSlot: 0,
    startYear: 2028,
    startMonth: 3,
    parts: [],
    overpayments: [],
    allocation: "highest-rate-first",
    ...DEFAULT_SETTINGS,
    ...overrides,
  };
}

/** A part whose payments started in November 2027, four months before the first payment here. */
function part(overrides: Partial<PlanPart> = {}): PlanPart {
  return { id: "p", name: "Part", started: { month: 11, year: 2027 }, amount: 70_000, annualRate: 0.04, ...overrides };
}

describe("partTerms", () => {
  it("takes the payments already made off the usual term", () => {
    expect(partTerms(plan(), part())).toMatchObject({ original: 300, made: 4, left: 296 });
  });

  it("uses the part's own term", () => {
    expect(partTerms(plan(), part({ termMonths: 240 })).left).toBe(236);
  });

  it("ends the deal the usual number of years after the start", () => {
    expect(partTerms(plan(), part()).dealEnd).toEqual({ year: 2032, month: 10 });
  });

  it("has no deal end for a deal that lasts the whole term", () => {
    expect(partTerms(plan(), part({ dealMonths: 0 }))).toMatchObject({ dealLength: null, dealEnd: null, chargeRates: null });
  });

  it("charges the typical rates for each year of the deal", () => {
    expect(partTerms(plan(), part()).chargeRates).toEqual([0.05, 0.04, 0.03, 0.02, 0.01]);
  });

  it("fills years missing from the part's own rates with the typical ones", () => {
    expect(partTerms(plan(), part({ charge: [0.06, 0.05] })).chargeRates).toEqual([0.06, 0.05, 0.03, 0.02, 0.01]);
  });

  it("has no charge when the settings say none", () => {
    expect(partTerms(plan({ charge: "none" }), part()).chargeRates).toBeNull();
  });

  it("gives a part that starts after the first payment its whole term from then", () => {
    expect(partTerms(plan(), part({ started: { month: 6, year: 2028 } }))).toMatchObject({ made: 0, startsAfter: 3, left: 300, problem: null });
  });

  it.each([
    { name: "a term that has ended", started: { month: 3, year: 2003 }, expected: "term-ended" },
    { name: "a term with a month left", started: { month: 4, year: 2003 }, expected: null },
  ])("spots $name", ({ started, expected }) => {
    expect(partTerms(plan(), part({ started })).problem).toBe(expected);
  });
});

describe("typicalCharge", () => {
  it.each([
    { years: 2, expected: [0.02, 0.01] },
    { years: 6, expected: [0.05, 0.05, 0.04, 0.03, 0.02, 0.01] },
  ])("charges 1% in the final year and 1% more each year before, up to 5%: $years years", ({ years, expected }) => {
    expect(typicalCharge(years)).toEqual(expected);
  });
});

describe("resolvePart", () => {
  it("gives the term left at the first payment", () => {
    expect(resolvePart(plan(), part())).toMatchObject({ termYears: 24, termMonths: 8 });
  });

  it("reverts to the SVR when the deal ends, with its charge until then counted from the start", () => {
    expect(resolvePart(plan(), part())).toMatchObject({
      dealEnd: { year: 2032, month: 10 },
      rateChanges: [],
      earlyRepaymentCharge: { untilMonth: 10, untilYear: 2032, rates: [0.05, 0.04, 0.03, 0.02, 0.01], fromMonth: 11, fromYear: 2027 },
    });
  });

  it("remortgages at the new rate from the month after the deal ends", () => {
    const resolved = resolvePart(plan({ afterDeal: "remortgage", remortgageRate: 0.035 }), part());

    // October 2032 is the 56th payment from March 2028, so the new rate starts after 56 payments.
    expect({ dealEnd: resolved.dealEnd, rateChanges: resolved.rateChanges }).toEqual({
      dealEnd: undefined,
      rateChanges: [{ id: "p-remortgage", afterMonths: 56, annualRate: 0.035 }],
    });
  });

  it("pays the new rate throughout when the deal ended before the first payment", () => {
    const resolved = resolvePart(plan({ afterDeal: "remortgage", remortgageRate: 0.035 }), part({ started: { month: 1, year: 2020 } }));

    expect(resolved).toMatchObject({ rateType: "fixed", annualRate: 0.035, rateChanges: [] });
  });

  it("starts a part that starts after the first payment later, over its whole term", () => {
    expect(resolvePart(plan(), part({ started: { month: 6, year: 2028 } }))).toMatchObject({ termYears: 25, termMonths: 0, startsAfter: 3 });
  });
});

describe("resolve", () => {
  it("moves a paid-off part's payment to the others, and keeps a payment up when a rate would lower it", () => {
    expect(resolve(plan({ parts: [part()] }))).toMatchObject({ whenPartClears: "redirect", whenPaymentFalls: "keep" });
  });
});

describe("chargeRateAt with a deal's start", () => {
  // A 28-month deal from November 2027: its third year is the short one at the end.
  const erc = { untilMonth: 2, untilYear: 2030, rates: [0.03, 0.02, 0.01], fromMonth: 11, fromYear: 2027 };

  it.each([
    { name: "the first year's last month", year: 2028, month: 10, expected: 0.03 },
    { name: "the second year's first month", year: 2028, month: 11, expected: 0.02 },
    { name: "the short final year", year: 2030, month: 1, expected: 0.01 },
  ])("counts years from the start: $name", ({ year, month, expected }) => {
    expect(chargeRateAt(erc, year, month)).toBe(expected);
  });
});

/** A file saved before parts had a start, with its first payment in March 2028. */
function legacy(parts: Part[], overrides: Partial<Scenario> = {}): ScenarioFile {
  return {
    version: 2,
    compared: ["s"],
    scenarios: [{ id: "s", name: "Scenario", colorSlot: 0, startYear: 2028, startMonth: 3, parts, overpayments: [], allocation: "highest-rate-first", whenPartClears: "redirect", ...overrides }],
  };
}

function legacyPart(overrides: Partial<Part> = {}): Part {
  return { id: "p", name: "Part", amount: 70_000, annualRate: 0.04, termYears: 20, rateChanges: [], ...overrides };
}

describe("fromLegacy", () => {
  it("keeps each part's term left", () => {
    const converted = fromLegacy(legacy([legacyPart({ termYears: 19, termMonths: 4, dealEnd: { month: 2, year: 2030 } })]));

    expect(resolve(converted.scenarios[0]!).parts[0]).toMatchObject({ termYears: 19, termMonths: 4 });
  });

  it("starts a part a year before its deal ends for each yearly charge rate", () => {
    const erc = { untilMonth: 2, untilYear: 2030, rates: [0.05, 0.04, 0.03, 0.02, 0.01] };
    const converted = fromLegacy(legacy([legacyPart({ dealEnd: { month: 2, year: 2030 }, earlyRepaymentCharge: erc })]));

    expect(converted.scenarios[0]!.parts[0]).toMatchObject({ started: { month: 3, year: 2025 }, charge: [0.05, 0.04, 0.03, 0.02, 0.01] });
  });

  it("ends the deal with the charge for a part that had a charge but no deal end", () => {
    const erc = { untilMonth: 2, untilYear: 2030, typical: true };
    const converted = fromLegacy(legacy([legacyPart({ earlyRepaymentCharge: erc })]));

    expect(resolve(converted.scenarios[0]!).parts[0]!.dealEnd).toEqual({ month: 2, year: 2030 });
  });

  it("turns a rate change into remortgaging at its rate when the deal ends", () => {
    const converted = fromLegacy(legacy([legacyPart({ rateChanges: [{ id: "r", afterMonths: 24, annualRate: 0.035 }] })]));

    expect(converted.scenarios[0]).toMatchObject({ afterDeal: "remortgage", remortgageRate: 0.035 });
  });

  it("takes the usual term and deal from what most parts have", () => {
    const deal = { dealEnd: { month: 2, year: 2032 } };
    const converted = fromLegacy(
      legacy([legacyPart({ id: "a", termYears: 22, ...deal }), legacyPart({ id: "b", termYears: 22, ...deal }), legacyPart({ id: "c", termYears: 9, ...deal })]),
    );

    expect(converted.scenarios[0]).toMatchObject({ dealYears: 4, termYears: 22 });
  });
});

describe("parsePlanFile", () => {
  it("reads a current file as it is", () => {
    const file = { version: 3 as const, compared: [], scenarios: [plan({ parts: [part()] })] };

    expect(parsePlanFile(JSON.parse(JSON.stringify(file)))).toEqual(file);
  });

  it("converts a file saved before parts had a start", () => {
    expect(parsePlanFile(legacy([legacyPart()])).version).toBe(3);
  });
});
