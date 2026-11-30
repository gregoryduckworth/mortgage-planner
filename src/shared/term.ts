import { termLength, type Part, type Scenario } from "./schema.js";

export type Started = NonNullable<Part["started"]>;

/** The longest term a part can have, in months. */
const MAX_TERM = 50 * 12;

/**
 * The months left at the first payment (`month`/`year`) of a mortgage whose payments started at
 * `started` over its original term: the original term less the payments made before then.
 */
export const termLeft = (started: Started, month: number, year: number): number =>
  termLength(started) - (year * 12 + month - (started.year * 12 + started.month));

/** Why a start can't give a term, or null if it can. */
export function startProblem(started: Started, month: number, year: number): "after" | "ended" | null {
  const left = termLeft(started, month, year);
  if (left > termLength(started)) return "after";
  if (left < 1) return "ended";
  return null;
}

/** The part with its term worked out from when it started, or unchanged if it has no start or the start can't give one. */
export function withTermFromStart(part: Part, month: number, year: number): Part {
  if (!part.started || startProblem(part.started, month, year)) return part;
  const left = Math.min(termLeft(part.started, month, year), MAX_TERM);
  return { ...part, termYears: Math.floor(left / 12), termMonths: left % 12 };
}

/** The scenario with each part's term worked out again from when it started, after its first payment moves. */
export const withTermsFromStarts = (scenario: Scenario): Scenario => ({
  ...scenario,
  parts: scenario.parts.map((part) => withTermFromStart(part, scenario.startMonth, scenario.startYear)),
});
