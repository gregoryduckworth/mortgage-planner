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
 * - yearly → monthly keeps the total: a twelfth of the amount every month, January to December,
 *   over the same years (£6,000 a year from 2026 to 2040 ↔ £500 a month for those 15 years);
 * - monthly → yearly pays twelve months' worth once a year, in the month it started, snapping a
 *   total within the pennies lost to rounding to whole pounds;
 * - from one-off, it becomes a single payment in that same month, ready to be extended;
 * - to one-off, it keeps its per-payment amount, paid in the month it started.
 */
export function switchFrequency(o: Overpayment, to: Overpayment["frequency"]): Overpayment {
  if (to === o.frequency) return o;
  if (o.frequency === "one-off") {
    return { ...o, frequency: to, toMonth: o.fromMonth, toYear: o.fromYear };
  }
  if (o.frequency === "yearly" && to === "monthly") {
    return { ...o, frequency: to, amount: round2(o.amount / 12), fromMonth: 1, toMonth: 12 };
  }
  if (o.frequency === "monthly" && to === "yearly") {
    const yearly = round2(o.amount * 12);
    return { ...o, frequency: to, amount: Math.abs(yearly - Math.round(yearly)) <= 0.06 ? Math.round(yearly) : yearly };
  }
  return { ...o, frequency: to };
}

/** Two overpayments with the same settings. */
const sameSettings = (a: Overpayment, b: Overpayment): boolean =>
  a.frequency === b.frequency &&
  a.amount === b.amount &&
  a.fromMonth === b.fromMonth &&
  a.fromYear === b.fromYear &&
  a.toMonth === b.toMonth &&
  a.toYear === b.toYear;

/**
 * A run of type switches with no edits in between: the overpayment as it was before the first
 * switch, and the last version a switch produced.
 */
export interface SwitchRun {
  origin: Overpayment;
  produced: Overpayment;
}

/**
 * Switches an overpayment's type without losing what was entered. While nothing has been edited
 * since the last switch, every type is worked out from the version before the run of switches
 * began, so flicking between types and back returns exactly what was there. An edit starts afresh.
 */
export function switchType(current: Overpayment, to: Overpayment["frequency"], run: SwitchRun | null): { next: Overpayment; run: SwitchRun } {
  const origin = run && sameSettings(run.produced, current) ? run.origin : current;
  const next = to === origin.frequency ? origin : switchFrequency(origin, to);
  return { next, run: { origin, produced: next } };
}
