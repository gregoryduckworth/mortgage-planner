import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ZodError } from "zod";
import { parseScenarioFile, type ScenarioFile } from "../shared/schema.js";
import { seedFile } from "../shared/seed.js";

export interface ReadResult {
  data: ScenarioFile;
  /** Set when the saved file couldn't be read: the name it was moved aside to, next to it. */
  recoveredFrom?: string;
}

/** Which browser tab a save came from, and its place in that tab's sequence of saves. */
export interface SaveOrigin {
  client: string;
  seq: number;
}

export type WriteResult = "saved" | "superseded";

export type Store = ReturnType<typeof createStore>;

/**
 * Scenarios live in one JSON file. Each write goes to its own temp file first, so a crash never
 * leaves half a file, and writes run one at a time in the order they arrive. A save older than
 * one already written from the same tab is skipped, so a slow save can't undo a later one.
 */
export function createStore(dataDir: string) {
  const file = join(dataDir, "scenarios.json");
  const lastSeq = new Map<string, number>();
  let lastWrite: Promise<unknown> = Promise.resolve();

  async function writeNow(data: ScenarioFile): Promise<void> {
    await mkdir(dataDir, { recursive: true });
    const temp = `${file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, JSON.stringify(data, null, 2));
      await rename(temp, file);
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
  }

  async function writeInOrder(data: ScenarioFile, origin?: SaveOrigin): Promise<WriteResult> {
    if (origin && origin.seq <= (lastSeq.get(origin.client) ?? 0)) return "superseded";
    await writeNow(data);
    if (origin) lastSeq.set(origin.client, origin.seq);
    return "saved";
  }

  return {
    /**
     * The saved scenarios, or the example ones on first run. A file that can't be understood
     * (corrupt, edited by hand, from a newer version) is moved aside rather than deleted, and the
     * example scenarios are returned so the planner still opens.
     */
    async read(): Promise<ReadResult> {
      let text: string;
      try {
        text = await readFile(file, "utf8");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return { data: seedFile };
        throw error;
      }
      try {
        return { data: parseScenarioFile(JSON.parse(text)) };
      } catch (error) {
        if (!(error instanceof SyntaxError || error instanceof ZodError)) throw error;
        const aside = `scenarios.broken-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
        await rename(file, join(dataDir, aside));
        return { data: seedFile, recoveredFrom: aside };
      }
    },

    write(data: ScenarioFile, origin?: SaveOrigin): Promise<WriteResult> {
      // Queue behind the previous write whether it succeeded or not.
      const next = lastWrite.catch(() => undefined).then(() => writeInOrder(data, origin));
      lastWrite = next;
      return next;
    },
  };
}
