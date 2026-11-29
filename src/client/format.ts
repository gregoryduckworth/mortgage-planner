const pounds = new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP", maximumFractionDigits: 0 });
const poundsAndPence = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export const money = (value: number, pence = false): string => (pence ? poundsAndPence : pounds).format(value);

/**
 * How an amount compares with another, e.g. "£3,293 less", or null when they're the same to the
 * nearest pound (or penny, with `pence`). `suffix` follows the amount, e.g. " a month".
 */
export function difference(value: number, reference: number, pence = false, suffix = ""): string | null {
  const gap = Math.abs(value - reference);
  if (gap < (pence ? 0.005 : 0.5)) return null;
  return `${money(gap, pence)} ${value < reference ? "less" : "more"}${suffix}`;
}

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

/**
 * Reads a number typed into a field, or null if it isn't one. In money fields commas separate
 * thousands (142,350.75), unless a comma is followed by just one or two final digits with no point
 * (9420,50), which is pence. Elsewhere, such as rates, a single comma is a decimal point, so a rate
 * typed as 4,5 is 4.5 and not 45.
 */
export function parseNumberInput(text: string, isMoney: boolean): number | null {
  let raw = text.replace(/[£%\s]/g, "");
  if (isMoney) {
    raw = !raw.includes(".") && /,\d{1,2}$/.test(raw) ? raw.replace(/,(\d{1,2})$/, ".$1") : raw;
    raw = raw.replace(/,/g, "");
  } else if (/^[^,.]*,[^,.]*$/.test(raw)) {
    raw = raw.replace(",", ".");
  }
  if (raw === "" || raw.includes(",")) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}
