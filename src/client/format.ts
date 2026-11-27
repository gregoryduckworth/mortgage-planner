const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
const poundsAndPence = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const money = (value: number, pence = false): string => (pence ? poundsAndPence : pounds).format(value);

export const monthYear = (date: { year: number; month: number }, month: "long" | "short" = "long"): string =>
  new Date(date.year, date.month - 1, 1).toLocaleDateString("en-GB", { month, year: "numeric" });

export const monthsBetween = (from: { year: number; month: number }, to: { year: number; month: number }): number =>
  (to.year - from.year) * 12 + (to.month - from.month);

export function duration(months: number): string {
  const years = Math.floor(Math.abs(months) / 12);
  const rest = Math.abs(months) % 12;
  const parts = [];
  if (years) parts.push(`${years} ${years === 1 ? "year" : "years"}`);
  if (rest || !years) parts.push(`${rest} ${rest === 1 ? "month" : "months"}`);
  return parts.join(", ");
}

export const percent = (rate: number): string => `${Number((rate * 100).toFixed(3))}%`;

/** Works on plain http too, where crypto.randomUUID isn't available. */
export const newId = (): string => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
