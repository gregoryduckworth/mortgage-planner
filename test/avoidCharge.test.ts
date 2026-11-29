import { describe, expect, it } from "vitest";
import { allowanceBreaches } from "../src/shared/allowance.js";
import { chargeAdvice } from "../src/shared/avoidCharge.js";
import type { Part, Scenario } from "../src/shared/schema.js";
import { simulate } from "../src/shared/simulate.js";

function part(overrides: Partial<Part> & Pick<Part, "amount">): Part {
  return { id: crypto.randomUUID(), name: "Part", annualRate: 0, termYears: 25, rateChanges: [], ...overrides };
}

/** £100,000 with a 5% charge until December 2026, and £12,000 overpaid in March 2026: £2,000 over the allowance. */
function scenario(overrides: Partial<Scenario> = {}, annualRate = 0.05): Scenario {
  return {
    id: "s",
    name: "Scenario",
    colorSlot: 0,
    startYear: 2026,
    startMonth: 1,
    parts: [part({ name: "A", amount: 100_000, annualRate, earlyRepaymentCharge: { untilMonth: 12, untilYear: 2026, rates: [0.05] } })],
    overpayments: [{ id: "o", frequency: "one-off", amount: 12_000, fromMonth: 3, fromYear: 2026, toMonth: 3, toYear: 2026 }],
    allocation: "highest-rate-first",
    whenPartClears: "redirect",
    ...overrides,
  };
}

const adviceFor = (s: Scenario) => chargeAdvice(s, allowanceBreaches(s, simulate(s)));

describe("chargeAdvice", () => {
  it("costs waiting as interest on what's over until the month after the charge ends", () => {
    // £2,000 held from March to January is 10 months at 5%: £83.33. The charge is 5% of £2,000: £100.
    expect(adviceFor(scenario())).toMatchObject({ over: 2_000, charge: 100, waitCost: 83.33, chargeEnds: { year: 2026, month: 12 } });
  });

  it.each([
    { annualRate: 0.05, best: "wait" }, // £83.33 of interest is less than the £100 charge
    { annualRate: 0.08, best: "pay" }, // £133.33 of interest is more than the charge
  ])("picks $best when the mortgage rate is $annualRate", ({ annualRate, best }) => {
    expect(adviceFor(scenario({}, annualRate))?.best).toBe(best);
  });

  it("suggests the highest-rate part with no charge, and costs the interest it gives up", () => {
    // A is at 5%. Paying the £2,000 into C at 4% instead gives up 1% for 10 months: £16.67.
    const s = scenario();
    s.parts.push(part({ name: "B", amount: 50_000, annualRate: 0.03 }), part({ name: "C", amount: 50_000, annualRate: 0.04 }));

    expect(adviceFor(s)).toMatchObject({ freePart: 2, otherPartCost: 16.67, best: "other-part" });
  });

  it("doesn't suggest another part when that would cost more than the charge", () => {
    // At 0%, B gives up 20% for 10 months on £2,000: £333.33, more than the £100 charge.
    const s = scenario({}, 0.2);
    s.parts.push(part({ name: "B", amount: 50_000 }));

    expect(adviceFor(s)).toMatchObject({ freePart: 1, otherPartCost: 333.33, best: "pay" });
  });

  it("doesn't suggest another part when the allowance is for the whole mortgage", () => {
    const s = scenario({ overpaymentAllowance: { share: 0.1, basis: "whole" } });
    s.parts[0]!.amount = 80_000;
    s.parts.push(part({ name: "B", amount: 20_000 }));

    expect(adviceFor(s)).toMatchObject({ freePart: null, otherPartCost: null });
  });

  it("gives no advice when the charge's rates aren't set", () => {
    const s = scenario();
    s.parts[0]!.earlyRepaymentCharge = { untilMonth: 12, untilYear: 2026 };

    expect(adviceFor(s)).toBeNull();
  });

  it("gives no advice when nothing goes over the allowance", () => {
    const s = scenario();
    s.overpayments[0]!.amount = 5_000;

    expect(adviceFor(s)).toBeNull();
  });
});
