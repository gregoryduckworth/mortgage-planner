import { parsePlanFile, type PlanFile } from "../shared/plan.js";
import { seedFile } from "../shared/seed.js";

/** Where plans are kept: this browser's local storage. */
export interface Storage {
  /** The saved plans, and where an unreadable copy was kept if the example was loaded instead. */
  load(): Promise<{ file: PlanFile; recoveredFrom: string | null }>;
  /** Saves the whole file; `seq` numbers the save within this tab. Rejects if it wasn't saved. */
  save(data: PlanFile, seq: number, options: { closing: boolean }): Promise<void>;
}

export const BROWSER_KEY = "mortgage-planner:scenarios";

/**
 * Plans kept in this browser's local storage. Nothing leaves the browser. The first visit starts
 * from the example plan. Plans saved before parts had a start date are converted as they load. A
 * saved copy that can't be read is kept under another key, and the example loaded instead.
 */
export function browserStorage(store: globalThis.Storage = window.localStorage, now: () => Date = () => new Date()): Storage {
  return {
    async load() {
      const saved = store.getItem(BROWSER_KEY);
      if (saved === null) return { file: seedFile, recoveredFrom: null };
      try {
        return { file: parsePlanFile(JSON.parse(saved)), recoveredFrom: null };
      } catch {
        const kept = `${BROWSER_KEY}:unreadable-${now().toISOString()}`;
        store.setItem(kept, saved);
        store.removeItem(BROWSER_KEY);
        return { file: seedFile, recoveredFrom: kept };
      }
    },
    async save(data) {
      try {
        store.setItem(BROWSER_KEY, JSON.stringify(data));
      } catch (e) {
        throw new Error(`this browser wouldn't store them (${(e as Error).name})`);
      }
    },
  };
}

/** The name a saved copy of the plans gets. */
export const PLANS_FILE_NAME = "mortgage-plans.json";

/** The plans as a file to keep or move to another browser. */
export const planFileText = (file: PlanFile): string => `${JSON.stringify(file, null, 2)}\n`;

/**
 * Plans read from a file saved here, or by the version of the app that kept them on a server.
 * Throws if the file isn't one.
 */
export function readPlanFile(text: string): PlanFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new Error("It isn't a plans file.");
  }
  try {
    return parsePlanFile(raw);
  } catch {
    throw new Error("It isn't a plans file, or it's from a newer version of the planner.");
  }
}
