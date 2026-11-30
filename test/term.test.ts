import { describe, expect, it } from "vitest";
import type { Part, Scenario } from "../src/shared/schema.js";
import { startProblem, termLeft, withTermFromStart, withTermsFromStarts } from "../src/shared/term.js";

/** Payments started in April 2020, over 25 years. */
const started = { month: 4, year: 2020, termYears: 25 };

function part(overrides: Partial<Part> = {}): Part {
  return { id: "p", name: "Part", amount: 80_000, annualRate: 0.04, termYears: 10, rateChanges: [], ...overrides };
}

describe("termLeft", () => {
  it.each([
    { name: "the month payments started", month: 4, year: 2020, expected: 300 },
    { name: "a month later", month: 5, year: 2020, expected: 299 },
    { name: "seven years and two months later", month: 6, year: 2027, expected: 214 },
  ])("takes the payments already made off the original term: $name", ({ month, year, expected }) => {
    expect(termLeft(started, month, year)).toBe(expected);
  });

  it("counts the original term's months", () => {
    expect(termLeft({ ...started, termMonths: 6 }, 4, 2021)).toBe(294);
  });
});

describe("startProblem", () => {
  it.each([
    { name: "the first payment is before payments started", month: 3, year: 2020, expected: "after" },
    { name: "the last payment is the first payment here", month: 3, year: 2045, expected: null },
    { name: "the term has ended", month: 4, year: 2045, expected: "ended" },
  ])("says when $name", ({ month, year, expected }) => {
    expect(startProblem(started, month, year)).toBe(expected);
  });
});

describe("withTermFromStart", () => {
  it("sets the term left in years and months", () => {
    expect(withTermFromStart(part({ started }), 6, 2027)).toMatchObject({ termYears: 17, termMonths: 10 });
  });

  it("keeps the term when the original term has ended", () => {
    expect(withTermFromStart(part({ started }), 1, 2046)).toMatchObject({ termYears: 10 });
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
