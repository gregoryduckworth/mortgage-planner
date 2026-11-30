import { describe, expect, it } from "vitest";
import type { Part, Scenario } from "../src/shared/schema.js";
import { originalTerm, startProblem, termLeft, withTermFromStart, withTermsFromStarts } from "../src/shared/term.js";

/** Payments started in April 2020, over 25 years. */
const started = { month: 4, year: 2020, termYears: 25 };

/** Payments started in April 2020, saved without an original term. */
const startOnly = { month: 4, year: 2020 };

function part(overrides: Partial<Part> = {}): Part {
  return { id: "p", name: "Part", amount: 80_000, annualRate: 0.04, termYears: 10, rateChanges: [], ...overrides };
}

describe("termLeft", () => {
  it.each([
    { name: "the month payments started", month: 4, year: 2020, expected: 300 },
    { name: "a month later", month: 5, year: 2020, expected: 299 },
    { name: "seven years and two months later", month: 6, year: 2027, expected: 214 },
  ])("takes the payments already made off the original term: $name", ({ month, year, expected }) => {
    expect(termLeft(part(), started, month, year)).toBe(expected);
  });

  it("counts the original term's months", () => {
    expect(termLeft(part(), { ...started, termMonths: 6 }, 4, 2021)).toBe(294);
  });

  it("takes the part's term left as the original term if none was saved", () => {
    expect(termLeft(part(), startOnly, 6, 2027)).toBe(34);
  });
});

describe("originalTerm", () => {
  it("is the part's term left if none was saved", () => {
    expect(originalTerm(part(), startOnly)).toBe(120);
  });
});

describe("startProblem", () => {
  it.each([
    { name: "the first payment is before payments started", month: 3, year: 2020, expected: "after" },
    { name: "the last payment is the first payment here", month: 3, year: 2045, expected: null },
    { name: "the term has ended", month: 4, year: 2045, expected: "ended" },
  ])("says when $name", ({ month, year, expected }) => {
    expect(startProblem(part(), started, month, year)).toBe(expected);
  });

});

describe("withTermFromStart", () => {
  it("sets the term left in years and months", () => {
    expect(withTermFromStart(part({ started }), 6, 2027)).toMatchObject({ termYears: 17, termMonths: 10 });
  });

  it("keeps the term when the original term has ended", () => {
    expect(withTermFromStart(part({ started }), 1, 2046)).toMatchObject({ termYears: 10 });
  });

  it("counts down from the term left when no original term was saved, and saves it", () => {
    // 10 years from April 2020, with 7 years and 2 months paid by June 2027.
    expect(withTermFromStart(part({ started: startOnly }), 6, 2027)).toMatchObject({ termYears: 2, termMonths: 10, started: { termYears: 10 } });
  });
});

describe("withTermsFromStarts", () => {
  it("works out again only the parts that have a start", () => {
    const scenario = { startMonth: 4, startYear: 2025, parts: [part({ started }), part({ id: "q" })] } as Scenario;

    expect(withTermsFromStarts(scenario).parts.map((p) => [p.termYears, p.termMonths])).toEqual([
      [20, 0],
      [10, undefined],
    ]);
  });
});

describe("moving the start of a part with a term already set", () => {
  it("counts the term set down by the payments made since the new start", () => {
    // 20 years set, with a first payment here in March 2028; moving the start to November 2027 leaves 19 years, 8 months.
    const set = part({ termYears: 20, started: { month: 3, year: 2028, termYears: 20 } });

    expect(withTermFromStart({ ...set, started: { ...set.started!, month: 11, year: 2027 } }, 3, 2028)).toMatchObject({ termYears: 19, termMonths: 8 });
  });
});
