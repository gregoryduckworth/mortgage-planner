import { describe, expect, it } from "vitest";
import { difference, duration, monthsBetween, parseNumberInput } from "../src/client/format.js";

describe("parseNumberInput", () => {
  it.each([
    { text: "142,350.75", isMoney: true, expected: 142_350.75 },
    { text: "£1,000", isMoney: true, expected: 1_000 },
    { text: "9420,50", isMoney: true, expected: 9_420.5 },
    { text: "1,000,000", isMoney: true, expected: 1_000_000 },
    { text: "4,5", isMoney: false, expected: 4.5 },
    { text: "4.5", isMoney: false, expected: 4.5 },
    { text: "3.92%", isMoney: false, expected: 3.92 },
    { text: "4.", isMoney: false, expected: 4 },
  ])("reads $text as $expected (money: $isMoney)", ({ text, isMoney, expected }) => {
    expect(parseNumberInput(text, isMoney)).toBe(expected);
  });

  it.each([
    { text: "", isMoney: true },
    { text: "abc", isMoney: true },
    { text: "1,2,3", isMoney: false },
    { text: "4,5.1", isMoney: false },
    { text: "-", isMoney: false },
  ])("rejects $text (money: $isMoney)", ({ text, isMoney }) => {
    expect(parseNumberInput(text, isMoney)).toBeNull();
  });
});

describe("monthsBetween", () => {
  it.each([
    { from: { year: 2026, month: 1 }, to: { year: 2026, month: 1 }, expected: 0 },
    { from: { year: 2026, month: 11 }, to: { year: 2027, month: 2 }, expected: 3 },
    { from: { year: 2041, month: 8 }, to: { year: 2040, month: 8 }, expected: -12 },
  ])("counts $expected months from $from.month/$from.year to $to.month/$to.year", ({ from, to, expected }) => {
    expect(monthsBetween(from, to)).toBe(expected);
  });
});

describe("duration", () => {
  it.each([
    { months: 0, expected: "0 months" },
    { months: 1, expected: "1 month" },
    { months: 12, expected: "1 year" },
    { months: 13, expected: "1 year, 1 month" },
    { months: 89, expected: "7 years, 5 months" },
    { months: -14, expected: "1 year, 2 months" },
  ])("describes $months months as '$expected'", ({ months, expected }) => {
    expect(duration(months)).toBe(expected);
  });
});

describe("difference", () => {
  it.each([
    { value: 133_312, reference: 136_605, pence: false, suffix: "", expected: "£3,293 less" },
    { value: 140_000, reference: 136_605, pence: false, suffix: "", expected: "£3,395 more" },
    { value: 136_605.4, reference: 136_605, pence: false, suffix: "", expected: null },
    { value: 1_934.27, reference: 1_934.27, pence: true, suffix: " a month", expected: null },
    { value: 2_054.27, reference: 1_934.27, pence: true, suffix: " a month", expected: "£120.00 more a month" },
  ])("describes $value against $reference as $expected", ({ value, reference, pence, suffix, expected }) => {
    expect(difference(value, reference, pence, suffix)).toBe(expected);
  });
});
