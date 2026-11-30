import { describe, expect, it } from "vitest";
import { parseScenarioFile, type Overpayment, type Part, type Scenario } from "../src/shared/schema.js";
import { monthlyPayment, overpaymentFor, partClearings, simulate } from "../src/shared/simulate.js";

function part(overrides: Partial<Part> & Pick<Part, "amount" | "annualRate" | "termYears">): Part {
  return { id: crypto.randomUUID(), name: "Part", rateChanges: [], ...overrides };
}

function overpayment(overrides: Partial<Overpayment> = {}): Overpayment {
  return { id: crypto.randomUUID(), frequency: "yearly", amount: 10_000, fromMonth: 12, fromYear: 2026, toMonth: 12, toYear: 2026, ...overrides };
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

/** An example three-part mortgage (made-up amounts), with £6k overpaid every December from 2026 to 2040. */
function exampleScenario(overrides: Partial<Scenario> = {}): Scenario {
  return scenario({
    parts: [
      part({ name: "Part 1", amount: 120_000, annualRate: 0.042, termYears: 20 }),
      part({ name: "Part 2", amount: 185_000, annualRate: 0.0375, termYears: 25 }),
      part({ name: "Part 3", amount: 40_000, annualRate: 0.054, termYears: 25 }),
    ],
    overpayments: [overpayment({ amount: 6_000, toYear: 2040 })],
    ...overrides,
  });
}

describe("monthlyPayment", () => {
  it.each([
    { balance: 100_000, rate: 0.06, months: 300, expected: 644.3 },
    { balance: 120_000, rate: 0.042, months: 240, expected: 739.88 },
    { balance: 185_000, rate: 0.0375, months: 300, expected: 951.14 },
    { balance: 12_000, rate: 0, months: 120, expected: 100 },
    { balance: 0, rate: 0.05, months: 120, expected: 0 },
  ])("pays $expected a month on $balance at $rate over $months months", ({ balance, rate, months, expected }) => {
    expect(monthlyPayment(balance, rate, months)).toBeCloseTo(expected, 2);
  });
});

describe("simulate, the example mortgage", () => {
  it("starts with the parts' combined monthly payment", () => {
    const result = simulate(exampleScenario());

    // 739.88 + 951.14 + 243.25, each from the standard repayment formula.
    expect(result.startingMonthlyPayment).toBeCloseTo(1934.27, 2);
  });

  it("keeps the recorded closing balance every year", () => {
    const result = simulate(exampleScenario());

    expect(result.years.map((y) => y.closing)).toEqual([
      329_754.7, 313_792.87, 297_079.94, 279_579.67, 261_253.95, 242_063.51, 222_065.92, 201_238.67, 179_547.23,
      156_955.71, 133_426.6, 108_921.63, 83_462.76, 57_032.59, 29_594.08, 7_108.76, 0,
    ]);
  });

  it("clears the mortgage with the final payment in April 2042", () => {
    const result = simulate(exampleScenario());

    expect(result.payoff).toEqual({ year: 2042, month: 4 });
  });

  it("clears the highest-rate part first", () => {
    const result = simulate(exampleScenario());

    expect(result.years.find((y) => y.year === 2031)?.partBalances).toEqual([87_129.51, 154_934, 0]);
  });

  it("takes seven more years when a cleared part's payment stops instead of moving on", () => {
    const result = simulate(exampleScenario({ whenPartClears: "stop" }));

    expect(result.payoff?.year).toBe(2049);
  });
});

describe("simulate, overpayment allocation", () => {
  const zeroRateParts = () => [
    part({ name: "A", amount: 60_000, annualRate: 0, termYears: 10 }),
    part({ name: "B", amount: 30_000, annualRate: 0, termYears: 10 }),
  ];

  it.each([
    { allocation: "by-balance" as const, expected: [48_000, 24_000] },
    { allocation: "highest-rate-first" as const, expected: [45_000, 27_000] },
  ])("splits a £9,000 overpayment $allocation", ({ allocation, expected }) => {
    const s = scenario({
      parts: zeroRateParts(),
      allocation,
      overpayments: [overpayment({ amount: 9_000 })],
    });

    const result = simulate(s);

    expect(result.years[0]?.partBalances).toEqual(expected);
  });

  it("never overpays more than is left to pay", () => {
    const s = scenario({
      parts: [part({ amount: 2_400, annualRate: 0, termYears: 2 })],
      overpayments: [overpayment({ amount: 5_000 })],
    });

    const result = simulate(s);

    expect(result.totalOverpaid).toBe(1_200);
  });
});

describe("simulate, overpayments split by monthly payment", () => {
  it("splits an overpayment in proportion to each part's monthly payment", () => {
    // At 0%: A pays £500 a month over 10 years, B £500 a month over 5, so they share it equally.
    const s = scenario({
      allocation: "by-payment",
      parts: [part({ name: "A", amount: 60_000, annualRate: 0, termYears: 10 }), part({ name: "B", amount: 30_000, annualRate: 0, termYears: 5 })],
      overpayments: [overpayment({ amount: 9_000 })],
    });

    const result = simulate(s);

    expect(result.years[0]?.partBalances).toEqual([49_500, 19_500]);
  });

  it("gives what a nearly paid-off part can't take to the others", () => {
    // Month 1 at 0%: A owes £1,100 after its £100 payment, B £119,000 after its £1,000. Split 1:10,
    // A's share of £22,000 would be £2,000, so it takes £1,100 and B takes the rest.
    const s = scenario({
      allocation: "by-payment",
      parts: [part({ name: "A", amount: 1_200, annualRate: 0, termYears: 1 }), part({ name: "B", amount: 120_000, annualRate: 0, termYears: 10 })],
      overpayments: [overpayment({ frequency: "one-off", amount: 22_000, fromMonth: 1 })],
    });

    const result = simulate(s);

    expect(result.months[0]?.partOverpaid).toEqual([1_100, 20_900]);
  });
});

describe("simulate, overpayments kept within the allowance", () => {
  const charge = { untilMonth: 12, untilYear: 2030 };

  it("fills a charged part up to its allowance, then the next highest rate", () => {
    // A owes £90,000, so takes £9,000 of the £12,000; the other £3,000 goes to B.
    const s = scenario({
      allocation: "within-allowance",
      parts: [part({ name: "A", amount: 90_000, annualRate: 0.05, termYears: 25, earlyRepaymentCharge: charge }), part({ name: "B", amount: 30_000, annualRate: 0.04, termYears: 25 })],
      overpayments: [overpayment({ frequency: "one-off", amount: 12_000, fromMonth: 3 })],
    });

    expect(simulate(s).months[2]?.partOverpaid).toEqual([9_000, 3_000]);
  });

  it("counts what's already been paid this year against the allowance", () => {
    // £6,000 in March and £6,000 in September: A has £3,000 of room left in September.
    const s = scenario({
      allocation: "within-allowance",
      parts: [part({ name: "A", amount: 90_000, annualRate: 0.05, termYears: 25, earlyRepaymentCharge: charge }), part({ name: "B", amount: 30_000, annualRate: 0.04, termYears: 25 })],
      overpayments: [overpayment({ frequency: "one-off", amount: 6_000, fromMonth: 3 }), overpayment({ frequency: "one-off", amount: 6_000, fromMonth: 9 })],
    });

    expect(simulate(s).months[8]?.partOverpaid).toEqual([3_000, 3_000]);
  });

  it("shares one allowance across the mortgage when it's counted that way", () => {
    // 10% of the £90,000 owed in all is £9,000, which A (the only part with a charge) can take.
    const s = scenario({
      allocation: "within-allowance",
      overpaymentAllowance: { share: 0.1, basis: "whole" },
      parts: [part({ name: "A", amount: 45_000, annualRate: 0.05, termYears: 25, earlyRepaymentCharge: charge }), part({ name: "B", amount: 45_000, annualRate: 0.04, termYears: 25 })],
      overpayments: [overpayment({ frequency: "one-off", amount: 12_000, fromMonth: 3 })],
    });

    expect(simulate(s).months[2]?.partOverpaid).toEqual([9_000, 3_000]);
  });

  it("pays the highest rate anyway when every part is at its allowance", () => {
    const s = scenario({
      allocation: "within-allowance",
      parts: [part({ amount: 90_000, annualRate: 0.05, termYears: 25, earlyRepaymentCharge: charge })],
      overpayments: [overpayment({ frequency: "one-off", amount: 12_000, fromMonth: 3 })],
    });

    expect(simulate(s).months[2]?.partOverpaid).toEqual([12_000]);
  });

  it("starts a new allowance each January", () => {
    // £12,000 a year. A owes £90,000 at the start, so takes £9,000; on 1 January 2027 it owes
    // £77,400 (a year's £3,600 of payments and the £9,000 off), so takes £7,740.
    const s = scenario({
      allocation: "within-allowance",
      parts: [part({ name: "A", amount: 90_000, annualRate: 0, termYears: 25, earlyRepaymentCharge: charge }), part({ name: "B", amount: 30_000, annualRate: 0, termYears: 25 })],
      overpayments: [overpayment({ amount: 12_000, fromMonth: 3, toYear: 2027 })],
    });

    const marches = simulate(s).months.filter((m) => m.month === 3).slice(0, 2);

    expect(marches.map((m) => m.partOverpaid[0])).toEqual([9_000, 7_740]);
  });
});

describe("simulate, a cleared part's payment with proportional allocation", () => {
  it("shares the cleared part's payment between the others by balance", () => {
    // At 0%: A pays £100 a month and clears after a year; B and C owe £10,800 and £21,600 by then.
    const s = scenario({
      allocation: "by-balance",
      parts: [
        part({ name: "A", amount: 1_200, annualRate: 0, termYears: 1 }),
        part({ name: "B", amount: 12_000, annualRate: 0, termYears: 10 }),
        part({ name: "C", amount: 24_000, annualRate: 0, termYears: 10 }),
      ],
    });

    const result = simulate(s);

    // Month 13: B pays £100 + £33.33 of A's payment, C pays £200 + £66.67.
    expect(result.months[12]?.partBalances).toEqual([0, 10_666.67, 21_333.33]);
  });
});

describe("simulate, calendar years", () => {
  it("totals a part year for a mortgage that starts in November", () => {
    const s = scenario({ startYear: 2026, startMonth: 11, parts: [part({ amount: 1_200, annualRate: 0, termYears: 1 })] });

    const result = simulate(s);

    expect(result.years.map((y) => [y.year, y.payment])).toEqual([
      [2026, 200],
      [2027, 1_000],
    ]);
  });
});

describe("simulate, a rate change on a part already paid off", () => {
  it("leaves the part paid off and charges it no interest", () => {
    const s = scenario({
      parts: [
        part({ name: "Paid early", amount: 5_000, annualRate: 0, termYears: 10, rateChanges: [{ id: "r", afterMonths: 12, annualRate: 0.08 }] }),
        part({ name: "Other", amount: 50_000, annualRate: 0, termYears: 10 }),
      ],
      overpayments: [overpayment({ frequency: "one-off", amount: 5_000, fromMonth: 1, fromYear: 2026 })],
    });

    const result = simulate(s);

    expect({ paidEarly: result.months[24]?.partBalances[0], interest: result.totalInterest }).toEqual({ paidEarly: 0, interest: 0 });
  });
});

describe("overpaymentFor", () => {
  const monthly = overpayment({ frequency: "monthly", amount: 100, fromMonth: 3, fromYear: 2026, toMonth: 2, toYear: 2027 });
  const yearly = overpayment({ frequency: "yearly", amount: 5_000, fromMonth: 6, fromYear: 2026, toMonth: 1, toYear: 2028 });
  const oneOff = overpayment({ frequency: "one-off", amount: 20_000, fromMonth: 9, fromYear: 2027, toMonth: 1, toYear: 2030 });

  it.each([
    { year: 2026, month: 2, expected: 0 }, // the month before it starts
    { year: 2026, month: 3, expected: 100 }, // its first month
    { year: 2027, month: 2, expected: 100 }, // its last month
    { year: 2027, month: 3, expected: 0 }, // the month after it ends
  ])("pays a monthly overpayment of £100 in $month/$year: £$expected", ({ year, month, expected }) => {
    expect(overpaymentFor(scenario({ overpayments: [monthly] }), year, month)).toBe(expected);
  });

  it.each([
    { year: 2026, month: 6, expected: 5_000 }, // the chosen month, first year
    { year: 2028, month: 6, expected: 5_000 }, // the chosen month, last year
    { year: 2027, month: 7, expected: 0 }, // another month in range
    { year: 2029, month: 6, expected: 0 }, // the chosen month, after the last year
  ])("pays a yearly overpayment only in its month, $month/$year: £$expected", ({ year, month, expected }) => {
    expect(overpaymentFor(scenario({ overpayments: [yearly] }), year, month)).toBe(expected);
  });

  it.each([
    { year: 2027, month: 9, expected: 20_000 }, // its month
    { year: 2028, month: 9, expected: 0 }, // the same month a year later
    { year: 2027, month: 10, expected: 0 }, // the month after
  ])("pays a one-off overpayment once, $month/$year: £$expected", ({ year, month, expected }) => {
    expect(overpaymentFor(scenario({ overpayments: [oneOff] }), year, month)).toBe(expected);
  });

  it("adds up overpayments that fall in the same month", () => {
    const s = scenario({ overpayments: [monthly, yearly] });

    expect(overpaymentFor(s, 2026, 6)).toBe(5_100);
  });
});

describe("simulate, proportional overpayments", () => {
  it("splits an overpayment across three equal balances so the parts add up to exactly what was paid", () => {
    const s = scenario({
      allocation: "by-balance",
      parts: [0, 1, 2].map(() => part({ amount: 30_000, annualRate: 0, termYears: 25 })),
      overpayments: [overpayment({ frequency: "one-off", amount: 1_000, fromMonth: 1, fromYear: 2026 })],
    });

    const result = simulate(s);

    expect(result.months[0]?.overpayment).toBe(1_000);
  });
});

describe("parseScenarioFile", () => {
  const v1File = (overpaymentTiming: "year-end" | "monthly") => ({
    version: 1,
    compared: ["s"],
    scenarios: [
      {
        ...scenario(),
        overpaymentTiming,
        overpayments: [{ id: "o", fromYear: 2026, toYear: 2041, amountPerYear: 12_000 }],
      },
    ],
  });

  it("turns a version 1 year-end overpayment into a yearly one paid every December", () => {
    const file = parseScenarioFile(v1File("year-end"));

    expect(file.scenarios[0]?.overpayments).toEqual([
      { id: "o", frequency: "yearly", amount: 12_000, fromMonth: 12, fromYear: 2026, toMonth: 12, toYear: 2041 },
    ]);
  });

  it("turns a version 1 monthly overpayment into a twelfth paid every month of those years", () => {
    const file = parseScenarioFile(v1File("monthly"));

    expect(file.scenarios[0]?.overpayments).toEqual([
      { id: "o", frequency: "monthly", amount: 1_000, fromMonth: 1, fromYear: 2026, toMonth: 12, toYear: 2041 },
    ]);
  });

  it("drops the version 1 scenario-wide overpayment timing", () => {
    const file = parseScenarioFile(v1File("year-end"));

    expect(file.scenarios[0]).not.toHaveProperty("overpaymentTiming");
  });

  it("reads a current-version file as it is", () => {
    const current = { version: 2, compared: ["s"], scenarios: [scenario({ overpayments: [overpayment()] })] };

    expect(parseScenarioFile(current)).toEqual(current);
  });

  it.each([
    { name: "whole years, as saved before months were added", term: { termYears: 25 } },
    { name: "years and months", term: { termYears: 22, termMonths: 7 } },
    { name: "months only", term: { termYears: 0, termMonths: 9 } },
  ])("reads a part whose term is $name", ({ term }) => {
    const file = { version: 2, compared: [], scenarios: [scenario({ parts: [part({ amount: 1_000, annualRate: 0.04, ...term })] })] };

    expect(parseScenarioFile(file).scenarios[0]?.parts[0]).toMatchObject(term);
  });

  it("rejects a part with no term", () => {
    const file = { version: 2, compared: [], scenarios: [scenario({ parts: [part({ amount: 1_000, annualRate: 0.04, termYears: 0, termMonths: 0 })] })] };

    expect(() => parseScenarioFile(file)).toThrow("at least a month");
  });
});

describe("partClearings", () => {
  /** A £12k part over one year and a £24k part over two, both at 0%: £1,000 a month each. */
  const twoParts = (whenPartClears: Scenario["whenPartClears"]) =>
    scenario({
      whenPartClears,
      parts: [part({ name: "A", amount: 12_000, annualRate: 0, termYears: 1 }), part({ name: "B", amount: 24_000, annualRate: 0, termYears: 2 })],
    });
  const clearingsOf = (s: Scenario) => partClearings(s, simulate(s));

  it("names the part paid off first, when, and the parts still owing", () => {
    const clearings = clearingsOf(twoParts("redirect"));

    expect(clearings).toEqual([expect.objectContaining({ part: 0, year: 2026, month: 12, remaining: [1] })]);
  });

  it("keeps the monthly total when the cleared part's payment moves on", () => {
    const [clearing] = clearingsOf(twoParts("redirect"));

    expect([clearing?.paymentBefore, clearing?.paymentAfter]).toEqual([2_000, 2_000]);
  });

  it("drops the monthly total by the cleared part's payment when it stops", () => {
    const [clearing] = clearingsOf(twoParts("stop"));

    expect([clearing?.paymentBefore, clearing?.paymentAfter]).toEqual([2_000, 1_000]);
  });

  it("leaves out the part that clears the mortgage", () => {
    const clearings = clearingsOf(scenario({ parts: [part({ amount: 12_000, annualRate: 0, termYears: 1 })] }));

    expect(clearings).toEqual([]);
  });

  it("lists two parts paid off in the same month separately, with the part still owing", () => {
    const s = scenario({
      parts: [
        part({ name: "Small A", amount: 1_000, annualRate: 0.06, termYears: 5 }),
        part({ name: "Small B", amount: 1_000, annualRate: 0.05, termYears: 5 }),
        part({ name: "Large", amount: 100_000, annualRate: 0.01, termYears: 25 }),
      ],
      overpayments: [overpayment({ frequency: "one-off", amount: 2_000, fromMonth: 1, fromYear: 2026 })],
    });

    const clearings = clearingsOf(s);

    expect(clearings.map(({ part, year, month, remaining }) => ({ part, year, month, remaining }))).toEqual([
      { part: 0, year: 2026, month: 1, remaining: [2] },
      { part: 1, year: 2026, month: 1, remaining: [2] },
    ]);
  });

  it("lists the parts still owing highest rate first", () => {
    const s = scenario({
      parts: [
        part({ name: "Short", amount: 1_200, annualRate: 0, termYears: 1 }),
        part({ name: "Low", amount: 50_000, annualRate: 0.02, termYears: 10 }),
        part({ name: "High", amount: 50_000, annualRate: 0.05, termYears: 10 }),
      ],
    });

    const [clearing] = clearingsOf(s);

    expect(clearing?.remaining).toEqual([2, 1]);
  });
});

describe("simulate, rate changes", () => {
  /** A short part that clears after a year, and a long one whose fixed rate ends after two. */
  const clearsThenRateChange = (newRate: number) =>
    scenario({
      parts: [
        part({ name: "Short", amount: 12_000, annualRate: 0, termYears: 1 }),
        part({ name: "Long", amount: 100_000, annualRate: 0.05, termYears: 25, rateChanges: [{ id: "r", afterMonths: 24, annualRate: newRate }] }),
      ],
    });

  it("keeps the same total after a part clears, even when a later rate change lowers the required payment", () => {
    const result = simulate(clearsThenRateChange(0.03));

    expect(result.months[24]?.payment).toBeCloseTo(result.months[23]?.payment ?? 0, 2);
  });

  it("raises the total after a part clears when a rate change requires more than is being paid", () => {
    const result = simulate(clearsThenRateChange(0.3));

    expect(result.months[24]?.payment).toBeGreaterThan(result.months[23]?.payment ?? 0);
  });


  it("recalculates the payment over the remaining term when a fixed rate ends", () => {
    const s = scenario({
      parts: [
        part({
          amount: 100_000,
          annualRate: 0.06,
          termYears: 25,
          rateChanges: [{ id: "r", afterMonths: 24, annualRate: 0.03 }],
        }),
      ],
    });

    const result = simulate(s);

    const balanceAfterFix = result.months[23]?.closing ?? 0;
    expect(result.months[24]?.payment).toBeCloseTo(monthlyPayment(balanceAfterFix, 0.03, 276), 2);
  });
});

describe("simulate, deals that end", () => {
  it("works the payment out again over the term left when a deal reverts to the SVR", () => {
    // £12,000 at 0% over 2 years is £500 a month; after a year, £6,000 is left to pay over 12
    // months at the 12% SVR, which is £533.09 a month.
    const s = scenario({ svr: 0.12, parts: [part({ amount: 12_000, annualRate: 0, termYears: 2, dealEnd: { month: 12, year: 2026 } })] });

    const result = simulate(s);

    expect([result.months[11]?.partPayments[0], result.months[12]?.partPayments[0]]).toEqual([500, 533.09]);
  });

  it("changes a tracker's payment when the base rate changes", () => {
    const s = scenario({
      baseRate: 0.04,
      baseRateChanges: [{ id: "c", fromMonth: 7, fromYear: 2026, rate: 0.03 }],
      parts: [part({ amount: 80_000, annualRate: 0, termYears: 25, rateType: "tracker", margin: 0.01 })],
    });

    const result = simulate(s);

    expect([result.months[5]?.partRates[0], result.months[6]?.partRates[0]]).toEqual([0.05, 0.04]);
  });

  it("charges the SVR's interest once a deal ends", () => {
    // £12,000 at 0% over 13 months is £923.08 a month, leaving £923.04 when the deal ends in
    // December 2026; a month at the 12% SVR (1%) on that is £9.23.
    const s = scenario({ svr: 0.12, parts: [part({ amount: 12_000, annualRate: 0, termYears: 1, termMonths: 1, dealEnd: { month: 12, year: 2026 } })] });

    const result = simulate(s);

    expect(result.months[12]?.interest).toBe(9.23);
  });
});

describe("simulate, when a rate change lowers the payment", () => {
  // £12,000 at 0% over 2 years is £500 a month. £1,200 overpaid in June 2026 leaves £4,800 when the
  // rate is set again after a year (still 0%), which the lender spreads over 12 months: £400.
  const plan = (whenPaymentFalls?: "keep" | "lower") =>
    scenario({
      whenPaymentFalls,
      parts: [part({ amount: 12_000, annualRate: 0, termYears: 2, rateChanges: [{ id: "r", afterMonths: 12, annualRate: 0 }] })],
      overpayments: [overpayment({ frequency: "one-off", amount: 1_200, fromMonth: 6 })],
    });

  it.each([
    { setting: undefined, name: "pays the lender's lower payment by default", expected: { year: 2027, month: 12 } },
    { setting: "lower" as const, name: "pays the lender's lower payment", expected: { year: 2027, month: 12 } },
    { setting: "keep" as const, name: "keeps paying £500, so it's paid off two months sooner", expected: { year: 2027, month: 10 } },
  ])("$name", ({ setting, expected }) => {
    expect(simulate(plan(setting)).payoff).toEqual(expected);
  });

  it("counts what's kept above the lender's payment as an overpayment", () => {
    expect(simulate(plan("keep")).months[12]?.partOverpaid).toEqual([100]);
  });
});

describe("simulate, edge cases", () => {
  it("has no payoff date when there is nothing to repay", () => {
    const result = simulate(scenario({ parts: [] }));

    expect(result.payoff).toBeNull();
  });

  it("pays a term of years and months over that many months", () => {
    // 1 year 6 months at 0% is 18 payments of £100, the last in June 2027.
    const s = scenario({ parts: [part({ amount: 1_800, annualRate: 0, termYears: 1, termMonths: 6 })] });

    const result = simulate(s);

    expect({ payment: result.startingMonthlyPayment, payoff: result.payoff }).toEqual({ payment: 100, payoff: { year: 2027, month: 6 } });
  });

  it("clears a part in the last month of its term despite penny rounding of the level payment", () => {
    const s = scenario({ parts: [part({ amount: 240_000, annualRate: 0.044, termYears: 25 })] });

    const result = simulate(s);

    expect(result.payoff).toEqual({ year: 2050, month: 12 });
  });

  it("starts the calendar at the scenario's start month", () => {
    const s = scenario({ startYear: 2027, startMonth: 11, parts: [part({ amount: 1_200, annualRate: 0, termYears: 1 })] });

    const result = simulate(s);

    expect(result.payoff).toEqual({ year: 2028, month: 10 });
  });
});
