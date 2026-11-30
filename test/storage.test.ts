import { describe, expect, it } from "vitest";
import { BROWSER_KEY, browserStorage, planFileText, readPlanFile } from "../src/client/storage.js";
import type { PlanFile } from "../src/shared/plan.js";
import { seedFile } from "../src/shared/seed.js";

/** An in-memory stand-in for the browser's local storage. */
function memoryStore(initial: Record<string, string> = {}, { full = false } = {}): globalThis.Storage {
  const items = new Map(Object.entries(initial));
  return {
    get length() {
      return items.size;
    },
    key: (i) => [...items.keys()][i] ?? null,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      if (full) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      items.set(key, value);
    },
    removeItem: (key) => void items.delete(key),
    clear: () => items.clear(),
  };
}

const saved: PlanFile = { ...seedFile, compared: [] };
const at = () => new Date("2026-03-01T09:00:00Z");

describe("browserStorage", () => {
  it("starts from the example plan on the first visit", async () => {
    expect(await browserStorage(memoryStore()).load()).toEqual({ file: seedFile, recoveredFrom: null });
  });

  it("loads what it saved", async () => {
    const storage = browserStorage(memoryStore());

    await storage.save(saved, 1, { closing: false });

    expect((await storage.load()).file).toEqual(saved);
  });

  it("keeps an unreadable copy under another key and loads the example instead", async () => {
    const store = memoryStore({ [BROWSER_KEY]: "{not json" });

    const loaded = await browserStorage(store, at).load();

    expect({ loaded, kept: store.getItem(`${BROWSER_KEY}:unreadable-2026-03-01T09:00:00.000Z`), main: store.getItem(BROWSER_KEY) }).toEqual({
      loaded: { file: seedFile, recoveredFrom: `${BROWSER_KEY}:unreadable-2026-03-01T09:00:00.000Z` },
      kept: "{not json",
      main: null,
    });
  });

  it("says why when the browser won't store the plans", async () => {
    await expect(browserStorage(memoryStore({}, { full: true })).save(saved, 1, { closing: false })).rejects.toThrow(
      "this browser wouldn't store them (QuotaExceededError)",
    );
  });
});

describe("readPlanFile", () => {
  it("reads plans saved to a file", () => {
    expect(readPlanFile(planFileText(seedFile))).toEqual(seedFile);
  });

  it("says when a file isn't a plans file", () => {
    expect(() => readPlanFile("{not json")).toThrow("It isn't a plans file.");
  });
});

describe("browserStorage, plans saved before parts had a start", () => {
  it("converts them as they load", async () => {
    const before = {
      version: 2,
      compared: [],
      scenarios: [{ id: "s", name: "Scenario", colorSlot: 0, startYear: 2028, startMonth: 3, parts: [], overpayments: [], allocation: "highest-rate-first", whenPartClears: "redirect" }],
    };

    const { file } = await browserStorage(memoryStore({ [BROWSER_KEY]: JSON.stringify(before) })).load();

    expect(file.version).toBe(3);
  });
});
