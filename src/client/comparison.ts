/** How many scenarios can be compared at once: one chart colour each. */
export const MAX_COMPARED = 8;

/** Adds a scenario to the comparison or takes it out, never going past `max`. */
export function toggleInComparison(compared: string[], id: string, max = MAX_COMPARED): string[] {
  if (compared.includes(id)) return compared.filter((c) => c !== id);
  return compared.length >= max ? compared : [...compared, id];
}
