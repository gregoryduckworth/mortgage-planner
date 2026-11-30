import { CLIENT_ID_HEADER, RECOVERED_HEADER, SAVE_SEQ_HEADER } from "../shared/api.js";
import { parseScenarioFile, type ScenarioFile } from "../shared/schema.js";
import { seedFile } from "../shared/seed.js";
import { newId } from "./format.js";

/** Where scenarios are kept: on the server (the usual build), or in this browser (the GitHub Pages build). */
export interface Storage {
  /** "server" or "browser", so the page can say where changes are saved. */
  kind: "server" | "browser";
  /** The saved scenarios, and where an unreadable copy was kept if the example was loaded instead. */
  load(): Promise<{ file: ScenarioFile; recoveredFrom: string | null }>;
  /** Saves the whole file; `seq` numbers the save within this tab. Rejects if it wasn't saved. */
  save(data: ScenarioFile, seq: number, options: { closing: boolean }): Promise<void>;
}

/** Browsers refuse a keepalive request (one that outlives the page) with a body over 64KB. */
const KEEPALIVE_LIMIT_BYTES = 60_000;

export const sizeOf = (data: ScenarioFile): number => new TextEncoder().encode(JSON.stringify(data)).length;

/** Scenarios kept by the app's own server, in its data folder. */
export function serverStorage(): Storage {
  const clientId = newId();
  return {
    kind: "server",
    async load() {
      const response = await fetch("/api/scenarios");
      if (!response.ok) throw new Error(`the server answered ${response.status}`);
      return { file: (await response.json()) as ScenarioFile, recoveredFrom: response.headers.get(RECOVERED_HEADER) };
    },
    async save(data, seq, { closing }) {
      const response = await fetch("/api/scenarios", {
        method: "PUT",
        headers: { "content-type": "application/json", [CLIENT_ID_HEADER]: clientId, [SAVE_SEQ_HEADER]: String(seq) },
        body: JSON.stringify(data),
        keepalive: closing && sizeOf(data) <= KEEPALIVE_LIMIT_BYTES,
      });
      if (!response.ok) throw new Error(`the server answered ${response.status}`);
    },
  };
}

export const BROWSER_KEY = "mortgage-planner:scenarios";

/**
 * Scenarios kept in this browser's local storage, for the GitHub Pages build, which has no server.
 * Nothing leaves the browser. The first visit starts from the example plan. A saved copy that can't
 * be read is kept under another key, and the example loaded instead, as the server does with its file.
 */
export function browserStorage(store: globalThis.Storage = window.localStorage, now: () => Date = () => new Date()): Storage {
  return {
    kind: "browser",
    async load() {
      const saved = store.getItem(BROWSER_KEY);
      if (saved === null) return { file: seedFile, recoveredFrom: null };
      try {
        return { file: parseScenarioFile(JSON.parse(saved)), recoveredFrom: null };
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

/** The GitHub Pages build ("pages" mode) saves in the browser; every other build uses the server. */
export const defaultStorage = (): Storage => (import.meta.env.MODE === "pages" ? browserStorage() : serverStorage());
