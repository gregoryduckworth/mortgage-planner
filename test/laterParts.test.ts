import { describe, expect, it } from "vitest";
import { allowanceBreaches } from "../src/shared/allowance.js";
import type { Overpayment, Part, Scenario } from "../src/shared/schema.js";
import { firstOwed, monthlyPayment, paidOffIndex, simulate } from "../src/shared/simulate.js";

function part(overrides: Partial<Part>): Part {
  return { id: crypto.randomUUID(), name: "Part", amount: 60_000, annualRate: 0.05, termYears: 10, rateChanges: [], ...overrides };
}

/** A plan from January 2028 with a part owed now and one borrowed six payments later, in July. */
function scenario(overrides: Partial<Scenario> = {}, later: Partial<Part> = {}): Scenario {
  return {
    id: "s",
    name: "Scenario",
    colorSlot: 0,
    startYear: 2028,
    startMonth: 1,
    parts: [part({ name: "Now" }), part({ name: "Later", amount: 30_000, annualRate: 0.04, termYears: 5, startsAfter: 6, ...later })],
    overpayments: [],
    allocation: "highest-rate-first",
    whenPartClears: "redirect",
    ...overrides,
  };
}

const yearly = (amount: number): Overpayment => ({ id: "o", frequency: "yearly", amount, fromMonth: 12, fromYear: 2028, toMonth: 12, toYear: 2028 });

describe("simulate, a part that starts later", () => {
  it("owes nothing before it starts", () => {
    const result = simulate(scenario());

    expect(result.months.slice(0, 6).map((m) => m.partBalances[1])).toEqual([0, 0, 0, 0, 0, 0]);
  });

  it("is borrowed when it starts, and pays over its whole term from then", () => {
    const result = simulate(scenario());

    expect(result.months[6]?.partPayments[1]).toBe(monthlyPayment(30_000, 0.04, 60));
  });

  it("is paid off at the end of its term counted from its start", () => {
    // Stopping the other part's payment once it's paid off leaves this one to its own payments.
    const result = simulate(scenario({ whenPartClears: "stop", parts: [part({ termYears: 1 }), part({ amount: 30_000, termYears: 5, startsAfter: 6 })] }));

    // Its 60th payment is the 66th of the plan, in June 2033.
    expect(result.payoff).toEqual({ year: 2033, month: 6 });
  });

  it("isn't counted as paid off before it starts", () => {
    expect(paidOffIndex(simulate(scenario()), 1)).toBeGreaterThan(6);
  });

  it("doesn't let the plan finish while a part is still to start", () => {
    // The first part is cleared by its one payment, well before the second starts.
    const result = simulate(scenario({ parts: [part({ amount: 500, termYears: 0, termMonths: 1 }), part({ amount: 30_000, termYears: 5, startsAfter: 6 })] }));

    expect(result.payoff).toEqual({ year: 2033, month: 6 });
  });

  it("has an allowance in its first year of a share of what's borrowed", () => {
    const charged = { earlyRepaymentCharge: { untilMonth: 12, untilYear: 2030, rates: [0.03] }, annualRate: 0.06 };
    const result = simulate(scenario({ overpayments: [yearly(4_000)] }, charged));

    expect(allowanceBreaches(scenario({ overpayments: [yearly(4_000)] }, charged), result)[0]).toMatchObject({ year: 2028, allowance: 3_000, overpaid: 4_000 });
  });

  it("adds the new part's payment to the monthly total", () => {
    const result = simulate(scenario());

    expect(result.months[6]!.payment - result.months[5]!.payment).toBeCloseTo(monthlyPayment(30_000, 0.04, 60), 2);
  });
});

describe("firstOwed", () => {
  it("is the first payment with anything owed, when every part starts later", () => {
    const result = simulate(scenario({ parts: [part({ startsAfter: 4 }), part({ startsAfter: 9 })] }));

    expect(firstOwed(result)).toBe(4);
  });
});

describe("startingMonthlyPayment, when every part starts later", () => {
  it("is the payment once the first part starts", () => {
    const result = simulate(scenario({ parts: [part({ startsAfter: 4 }), part({ amount: 30_000, startsAfter: 9 })] }));

    expect(result.startingMonthlyPayment).toBe(monthlyPayment(60_000, 0.05, 120));
  });
});
