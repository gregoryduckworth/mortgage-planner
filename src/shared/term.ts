import { termLength, type Part, type Scenario } from "./schema.js";

export type Started = NonNullable<Part["started"]>;

/** The longest term a part can have, in months. */
const MAX_TERM = 50 * 12;

/** The payments made before the first payment here (`month`/`year`), since payments started. */
const paymentsMade = (started: Started, month: number, year: number): number => year * 12 + month - (started.year * 12 + started.month);

/** The months of a part's original term: as entered, or the part's term left if none has been. */
export const originalTerm = (part: Part, started: Started): number =>
  started.termYears === undefined ? termLength(part) : termLength({ termYears: started.termYears, termMonths: started.termMonths });

/** The months left at the first payment here: the original term less the payments already made. */
export const termLeft = (part: Part, started: Started, month: number, year: number): number =>
  originalTerm(part, started) - paymentsMade(started, month, year);

/** Why a start can't give a term, or null if it can. */
export function startProblem(part: Part, started: Started, month: number, year: number): "after" | "ended" | null {
  if (paymentsMade(started, month, year) < 0) return "after";
  if (termLeft(part, started, month, year) < 1) return "ended";
  return null;
}

/**
 * The part with its term left worked out from when it started and its original term, which is
 * filled in from the term left if it hasn't been entered. The term left is unchanged if they can't give one.
 */
export function withTermFromStart(part: Part, month: number, year: number): Part {
  if (!part.started) return part;
  const original = originalTerm(part, part.started);
  const started = { ...part.started, termYears: Math.floor(original / 12), termMonths: original % 12 || undefined };
  const filled = { ...part, started };
  if (startProblem(filled, started, month, year)) return filled;
  const left = Math.min(termLeft(filled, started, month, year), MAX_TERM);
  return { ...filled, termYears: Math.floor(left / 12), termMonths: left % 12 };
}

/** The scenario with each part's term worked out again from when it started, after its first payment moves. */
export const withTermsFromStarts = (scenario: Scenario): Scenario => ({
  ...scenario,
  parts: scenario.parts.map((part) => withTermFromStart(part, scenario.startMonth, scenario.startYear)),
});
