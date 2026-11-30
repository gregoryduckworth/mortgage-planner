import { describe, expect, it } from "vitest";
import { baseRateAt, marginFor, rateAt, svrAt, usesRates, type RateScenario } from "../src/shared/rates.js";
import type { Part } from "../src/shared/schema.js";

function part(overrides: Partial<Part> = {}): Part {
  return { id: "p", name: "Part", amount: 80_000, annualRate: 0.04, termYears: 25, rateChanges: [], ...overrides };
}

/** Payments from January 2026, so payment t is in month t + 1 of 2026 for the first year. */
function rates(overrides: Partial<RateScenario> = {}): RateScenario {
  return { startYear: 2026, startMonth: 1, svr: 0.07, baseRate: 0.04, ...overrides };
}

describe("rateAt", () => {
  it("keeps a fixed rate with no end date for the whole term", () => {
    expect(rateAt(rates(), part(), 299)).toBe(0.04);
  });

  it.each([
    { name: "the deal's last month", t: 11, expected: 0.04 },
    { name: "the month after the deal ends", t: 12, expected: 0.07 },
  ])("pays the deal rate until it ends, then the SVR: $name", ({ t, expected }) => {
    const fixed = part({ dealEnd: { month: 12, year: 2026 } });

    expect(rateAt(rates(), fixed, t)).toBe(expected);
  });

  it("tracks the base rate plus the margin, following a base rate change from its month", () => {
    const tracker = part({ rateType: "tracker", margin: 0.0075 });
    const s = rates({ baseRateChanges: [{ id: "c", fromMonth: 6, fromYear: 2026, rate: 0.035 }] });

    expect([rateAt(s, tracker, 4), rateAt(s, tracker, 5)]).toEqual([0.0475, 0.0425]);
  });

  it("takes a variable deal's discount off the SVR", () => {
    const variable = part({ rateType: "variable", margin: 0.015 });

    expect(rateAt(rates(), variable, 0)).toBe(0.055);
  });

  it("lets a rate change replace the SVR once a deal has ended", () => {
    const remortgaged = part({ dealEnd: { month: 12, year: 2026 }, rateChanges: [{ id: "r", afterMonths: 14, annualRate: 0.045 }] });

    expect([rateAt(rates(), remortgaged, 13), rateAt(rates(), remortgaged, 14)]).toEqual([0.07, 0.045]);
  });

  it("uses the first of two rate changes after the same number of months", () => {
    const twice = part({
      rateChanges: [
        { id: "a", afterMonths: 12, annualRate: 0.05 },
        { id: "b", afterMonths: 12, annualRate: 0.06 },
      ],
    });

    expect(rateAt(rates(), twice, 12)).toBe(0.05);
  });
});

describe("baseRateAt", () => {
  it("uses the latest change that has started", () => {
    const s = rates({
      baseRateChanges: [
        { id: "a", fromMonth: 1, fromYear: 2027, rate: 0.035 },
        { id: "b", fromMonth: 1, fromYear: 2028, rate: 0.03 },
      ],
    });

    expect([baseRateAt(s, 2026, 12), baseRateAt(s, 2027, 6), baseRateAt(s, 2028, 1)]).toEqual([0.04, 0.035, 0.03]);
  });
});

describe("svrAt", () => {
  it("moves the SVR by as much as the base rate moves", () => {
    const s = rates({ baseRateChanges: [{ id: "a", fromMonth: 1, fromYear: 2027, rate: 0.035 }] });

    expect(svrAt(s, 2027, 1)).toBe(0.065);
  });
});

describe("marginFor", () => {
  it.each([
    { to: "tracker" as const, expected: 0.005 },
    { to: "variable" as const, expected: 0.025 },
  ])("keeps a 4.5% fixed rate the same when it becomes a $to", ({ to, expected }) => {
    expect(marginFor(rates(), part({ annualRate: 0.045 }), to)).toBe(expected);
  });

  it("never sets a margin below 0", () => {
    expect(marginFor(rates(), part({ annualRate: 0.03 }), "tracker")).toBe(0);
  });
});

describe("usesRates", () => {
  it.each([
    { name: "fixed parts with no end date", parts: [part()], expected: { svr: false, baseRate: false } },
    { name: "a tracker", parts: [part({ rateType: "tracker" })], expected: { svr: false, baseRate: true } },
    { name: "a deal that ends", parts: [part({ dealEnd: { month: 12, year: 2028 } })], expected: { svr: true, baseRate: true } },
    { name: "a variable deal", parts: [part({ rateType: "variable" })], expected: { svr: true, baseRate: true } },
    { name: "a deal that ends on a part with nothing owed", parts: [part({ amount: 0, dealEnd: { month: 12, year: 2028 } })], expected: { svr: false, baseRate: false } },
  ])("asks for the rates needed by $name", ({ parts, expected }) => {
    expect(usesRates({ parts })).toEqual(expected);
  });
});
