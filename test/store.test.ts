import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createStore } from "../src/server/store.js";
import { seedFile } from "../src/shared/seed.js";

/** Integration test: the store against a real temporary directory. */
describe("createStore", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "mortgage-store-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const named = (name: string) => ({ ...seedFile, scenarios: seedFile.scenarios.map((s) => ({ ...s, name })) });

  it("completes overlapping writes and keeps the last one", async () => {
    const store = createStore(dir);

    await Promise.all([store.write(named("first")), store.write(named("second")), store.write(named("third"))]);

    const saved = JSON.parse(await readFile(join(dir, "scenarios.json"), "utf8"));
    expect(saved.scenarios[0].name).toBe("third");
  });

  it("leaves no temp files behind", async () => {
    const store = createStore(dir);

    await Promise.all([store.write(named("first")), store.write(named("second"))]);

    expect(await readdir(dir)).toEqual(["scenarios.json"]);
  });
});
