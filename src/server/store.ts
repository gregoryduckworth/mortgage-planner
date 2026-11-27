import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { parseScenarioFile, type ScenarioFile } from "../shared/schema.js";
import { seedFile } from "../shared/seed.js";

/**
 * Scenarios live in one JSON file. Each write goes to its own temp file first, so a crash never
 * leaves half a file, and writes run one at a time, so the last one to arrive is the one kept.
 */
export function createStore(dataDir: string) {
  const file = join(dataDir, "scenarios.json");
  let lastWrite: Promise<void> = Promise.resolve();

  async function writeNow(data: ScenarioFile): Promise<void> {
    await mkdir(dataDir, { recursive: true });
    const temp = `${file}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify(data, null, 2));
    await rename(temp, file);
  }

  return {
    async read(): Promise<ScenarioFile> {
      try {
        return parseScenarioFile(JSON.parse(await readFile(file, "utf8")));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return seedFile;
        throw error;
      }
    },
    write(data: ScenarioFile): Promise<void> {
      // Queue behind the previous write whether it succeeded or not.
      const next = lastWrite.catch(() => undefined).then(() => writeNow(data));
      lastWrite = next;
      return next;
    },
  };
}
