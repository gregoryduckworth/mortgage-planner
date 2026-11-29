import { describe, expect, it } from "vitest";
import { paymentCount, switchFrequency } from "../src/shared/overpayments.js";
import type { Overpayment } from "../src/shared/schema.js";

function overpayment(overrides: Partial<Overpayment> = {}): Overpayment {
  return { id: "o", frequency: "yearly", amount: 10_000, fromMonth: 12, fromYear: 2026, toMonth: 12, toYear: 2030, ...overrides };
}

describe("paymentCount", () => {
  it.each([
    { name: "a one-off", o: overpayment({ frequency: "one-off" }), expected: 1 },
    { name: "a yearly one from 2026 to 2030", o: overpayment({ frequency: "yearly" }), expected: 5 },
    { name: "a monthly one from March 2026 to February 2027", o: overpayment({ frequency: "monthly", fromMonth: 3, toMonth: 2, toYear: 2027 }), expected: 12 },
    { name: "a monthly one that starts and ends in the same month", o: overpayment({ frequency: "monthly", fromMonth: 5, toMonth: 5, toYear: 2026 }), expected: 1 },
    { name: "a yearly one that ends before it starts", o: overpayment({ frequency: "yearly", fromYear: 2030, toYear: 2028 }), expected: 0 },
    { name: "a monthly one that ends before it starts", o: overpayment({ frequency: "monthly", fromMonth: 6, toMonth: 5, toYear: 2026 }), expected: 0 },
  ])("counts $expected payments for $name", ({ o, expected }) => {
    expect(paymentCount(o)).toBe(expected);
  });
});

describe("switchFrequency", () => {
  it("turns a yearly amount into a twelfth a month", () => {
    const switched = switchFrequency(overpayment({ frequency: "yearly", amount: 10_000 }), "monthly");

    expect(switched).toMatchObject({ frequency: "monthly", amount: 833.33 });
  });

  it("turns a monthly amount back into whole pounds a year when only rounding pennies are out", () => {
    const switched = switchFrequency(overpayment({ frequency: "monthly", amount: 833.33 }), "yearly");

    expect(switched).toMatchObject({ frequency: "yearly", amount: 10_000 });
  });

  it("keeps the pence of a monthly amount that doesn't come to whole pounds a year", () => {
    const switched = switchFrequency(overpayment({ frequency: "monthly", amount: 100.55 }), "yearly");

    expect(switched.amount).toBe(1_206.6);
  });

  it.each(["monthly", "yearly"] as const)("turns a one-off into a single %s payment in the same month", (to) => {
    const oneOff = overpayment({ frequency: "one-off", amount: 20_000, fromMonth: 3, fromYear: 2027, toMonth: 12, toYear: 2030 });

    const switched = switchFrequency(oneOff, to);

    expect({ amount: switched.amount, count: paymentCount(switched) }).toEqual({ amount: 20_000, count: 1 });
  });

  it("keeps the per-payment amount when becoming a one-off", () => {
    const switched = switchFrequency(overpayment({ frequency: "monthly", amount: 500 }), "one-off");

    expect(switched).toMatchObject({ frequency: "one-off", amount: 500 });
  });

  it("leaves an overpayment alone when switched to the type it already is", () => {
    const o = overpayment();

    expect(switchFrequency(o, "yearly")).toBe(o);
  });
});
