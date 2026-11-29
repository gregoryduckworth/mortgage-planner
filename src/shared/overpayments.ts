import type { Overpayment } from "./schema.js";

const round2 = (value: number): number => Math.round(value * 100) / 100;

/** How many payments an overpayment makes: 0 if it ends before it starts. */
export function paymentCount(o: Overpayment): number {
  if (o.frequency === "one-off") return 1;
  if (o.frequency === "yearly") return Math.max(0, o.toYear - o.fromYear + 1);
  return Math.max(0, (o.toYear - o.fromYear) * 12 + (o.toMonth - o.fromMonth) + 1);
}

/**
 * The same overpayment as another type, changed so it doesn't suddenly pay far more or less:
 * - monthly ↔ yearly keeps the total a year (£10,000 a year ↔ £833.33 a month); going back to
 *   yearly snaps a total within the pennies lost to rounding to whole pounds;
 * - from one-off, it becomes a single payment in that same month, ready to be extended;
 * - to one-off, it keeps its per-payment amount, paid in the month it started.
 */
export function switchFrequency(o: Overpayment, to: Overpayment["frequency"]): Overpayment {
  if (to === o.frequency) return o;
  if (o.frequency === "one-off") {
    return { ...o, frequency: to, toMonth: o.fromMonth, toYear: o.fromYear };
  }
  if (o.frequency === "yearly" && to === "monthly") {
    return { ...o, frequency: to, amount: round2(o.amount / 12) };
  }
  if (o.frequency === "monthly" && to === "yearly") {
    const yearly = round2(o.amount * 12);
    return { ...o, frequency: to, amount: Math.abs(yearly - Math.round(yearly)) <= 0.06 ? Math.round(yearly) : yearly };
  }
  return { ...o, frequency: to };
}
