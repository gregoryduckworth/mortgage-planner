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

  it("works out moving the extra to a part with no charge by running the plan that way", () => {
    // A (5%) keeps to its £10,000 allowance and the other £2,000 goes to B, so no charge is due.
    const s = scenario();
    s.parts.push(part({ name: "B", amount: 50_000, annualRate: 0.04 }));

    expect(adviceFor(s)?.move).toMatchObject({ receivers: [1], charges: 0 });
  });

  it("shows moving the extra to a lower rate can cost more than the charge", () => {
    // Nothing later pays A back down, so B's 1% lower rate costs about £1,000 over the years, far
    // more than the £100 charge; waiting (£83.33 of interest) is cheapest.
    const s = scenario();
    s.parts.push(part({ name: "B", amount: 50_000, annualRate: 0.04 }));

    const advice = adviceFor(s);

    expect({ costsMore: (advice?.move?.interestChange ?? 0) > (advice?.charge ?? 0), best: advice?.best }).toEqual({ costsMore: true, best: "wait" });
  });

  it("picks moving the extra when the other part's rate is as high", () => {
    const s = scenario();
    s.parts.push(part({ name: "B", amount: 50_000, annualRate: 0.05 }));

    expect(adviceFor(s)?.best).toBe("move");
  });

  it("doesn't suggest moving the extra when there's nowhere else for it to go", () => {
    expect(adviceFor(scenario())?.move).toBeNull();
  });

  it("doesn't suggest moving the extra when the plan already keeps to the allowance", () => {
    const s = scenario({ allocation: "within-allowance" });
    s.parts.push(part({ name: "B", amount: 50_000, annualRate: 0.04 }));

    expect(allowanceBreaches(s, simulate(s))).toEqual([]);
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
