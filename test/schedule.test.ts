import { describe, expect, it } from "vitest";
import { overpaymentSchedule } from "../src/shared/schedule.js";
import type { Overpayment, Part, Scenario } from "../src/shared/schema.js";
import { simulate } from "../src/shared/simulate.js";

function part(overrides: Partial<Part>): Part {
  return { id: crypto.randomUUID(), name: "Part", amount: 30_000, annualRate: 0.04, termYears: 25, rateChanges: [], ...overrides };
}

function overpayment(overrides: Partial<Overpayment>): Overpayment {
  return { id: crypto.randomUUID(), frequency: "monthly", amount: 1_000, fromMonth: 1, fromYear: 2026, toMonth: 12, toYear: 2026, ...overrides };
}

/**
 * A owes £90,000 at 5% with a charge until December 2026, so its allowance that year is £9,000; B owes
 * £30,000 at 4% with no charge. Overpayments keep A within its allowance.
 */
function plan(overpayments: Overpayment[], charged = true): Scenario {
  return {
    id: "s",
    name: "Scenario",
    colorSlot: 0,
    startYear: 2026,
    startMonth: 1,
    parts: [
      part({ name: "A", amount: 90_000, annualRate: 0.05, earlyRepaymentCharge: charged ? { untilMonth: 12, untilYear: 2026, typical: true } : undefined }),
      part({ name: "B" }),
    ],
    overpayments,
    allocation: "within-allowance",
    whenPartClears: "redirect",
  };
}

const scheduleOf = (scenario: Scenario) => overpaymentSchedule(scenario, simulate(scenario));

describe("overpaymentSchedule", () => {
  it("switches a monthly overpayment to the next part once the allowance is used", () => {
    // £1,000 a month: nine months fill A's £9,000, then B takes the rest of the year.
    const schedule = scheduleOf(plan([overpayment({})]));

    expect(schedule?.runs).toEqual([
      { from: { year: 2026, month: 1 }, to: { year: 2026, month: 9 }, months: 9, amounts: [1_000, 0], parts: [0] },
      { from: { year: 2026, month: 10 }, to: { year: 2026, month: 12 }, months: 3, amounts: [0, 1_000], parts: [1] },
    ]);
  });

  it("splits a single payment between the parts", () => {
    const schedule = scheduleOf(plan([overpayment({ frequency: "one-off", amount: 12_000, fromMonth: 3 })]));

    expect(schedule?.runs).toEqual([{ from: { year: 2026, month: 3 }, to: { year: 2026, month: 3 }, months: 1, amounts: [9_000, 3_000], parts: [0, 1] }]);
  });

  it("says where overpayments go once the charge has ended", () => {
    const schedule = scheduleOf(plan([overpayment({ toYear: 2027 })]));

    expect(schedule?.after).toEqual({ from: { year: 2027, month: 1 }, parts: [0] });
  });

  it("has nothing to say when no part has a charge", () => {
    expect(scheduleOf(plan([overpayment({})], false))).toBeNull();
  });
});
