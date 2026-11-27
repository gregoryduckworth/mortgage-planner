import type { ScenarioFile } from "./schema.js";

/** First-run data: an example three-part mortgage with made-up amounts, to show how the planner works. */
export const seedFile: ScenarioFile = {
  version: 2,
  compared: ["current-plan"],
  scenarios: [
    {
      id: "current-plan",
      name: "Current plan",
      colorSlot: 0,
      startYear: 2026,
      startMonth: 1,
      parts: [
        { id: "part-1", name: "Part 1", amount: 120_000, annualRate: 0.042, termYears: 20, rateChanges: [] },
        { id: "part-2", name: "Part 2", amount: 185_000, annualRate: 0.0375, termYears: 25, rateChanges: [] },
        { id: "part-3", name: "Part 3", amount: 40_000, annualRate: 0.054, termYears: 25, rateChanges: [] },
      ],
      overpayments: [
        { id: "overpay-1", frequency: "yearly", amount: 6_000, fromMonth: 12, fromYear: 2026, toMonth: 12, toYear: 2040 },
      ],
      allocation: "highest-rate-first",
      whenPartClears: "redirect",
    },
  ],
};
