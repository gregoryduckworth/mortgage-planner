import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createStore } from "../src/server/store.js";
import { seedFile } from "../src/shared/seed.js";

/** Integration tests: the store against a real temporary directory. */
describe("createStore", () => {
  let dir: string;
  const file = () => join(dir, "scenarios.json");
  const savedName = async () => JSON.parse(await readFile(file(), "utf8")).scenarios[0].name;
  const named = (name: string) => ({ ...seedFile, scenarios: seedFile.scenarios.map((s) => ({ ...s, name })) });

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "mortgage-store-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  describe("read", () => {
    it("starts from the example scenarios when nothing has been saved", async () => {
      const result = await createStore(dir).read();

      expect(result).toEqual({ data: seedFile });
    });

    it("upgrades a version 1 file as it reads it", async () => {
      const [example] = seedFile.scenarios;
      const { overpayments: _, ...rest } = example!;
      await writeFile(
        file(),
        JSON.stringify({
          version: 1,
          compared: [rest.id],
          scenarios: [{ ...rest, overpaymentTiming: "year-end", overpayments: [{ id: "o", fromYear: 2026, toYear: 2030, amountPerYear: 5_000 }] }],
        }),
      );

      const { data } = await createStore(dir).read();

      expect(data.scenarios[0]?.overpayments).toEqual([
        { id: "o", frequency: "yearly", amount: 5_000, fromMonth: 12, fromYear: 2026, toMonth: 12, toYear: 2030 },
      ]);
    });

    it.each([
      { name: "isn't JSON", content: "{ not json" },
      { name: "doesn't match the schema", content: JSON.stringify({ version: 2, scenarios: [{ id: "x" }], compared: [] }) },
    ])("moves a file that $name aside and starts from the example", async ({ content }) => {
      await writeFile(file(), content);

      const result = await createStore(dir).read();

      expect(result.data).toEqual(seedFile);
      expect(await readFile(join(dir, result.recoveredFrom!), "utf8")).toBe(content);
    });
  });

  describe("write", () => {
    it("completes overlapping writes and keeps the last one", async () => {
      const store = createStore(dir);

      await Promise.all([store.write(named("first")), store.write(named("second")), store.write(named("third"))]);

      expect(await savedName()).toBe("third");
    });

    it("leaves no temp files behind", async () => {
      const store = createStore(dir);

      await Promise.all([store.write(named("first")), store.write(named("second"))]);

      expect(await readdir(dir)).toEqual(["scenarios.json"]);
    });

    it("skips a save older than one already written from the same tab", async () => {
      const store = createStore(dir);
      await store.write(named("newer"), { client: "tab", seq: 2 });

      const result = await store.write(named("older"), { client: "tab", seq: 1 });

      expect({ result, saved: await savedName() }).toEqual({ result: "superseded", saved: "newer" });
    });

    it("keeps each tab's sequence separate", async () => {
      const store = createStore(dir);
      await store.write(named("tab A"), { client: "a", seq: 5 });

      const result = await store.write(named("tab B"), { client: "b", seq: 1 });

      expect({ result, saved: await savedName() }).toEqual({ result: "saved", saved: "tab B" });
    });

    it("removes its temp file when a write fails", async () => {
      // A directory where the file should be makes the final rename fail.
      await mkdir(file());

      await expect(createStore(dir).write(named("x"))).rejects.toThrow();

      expect((await readdir(dir)).filter((f) => f.endsWith(".tmp"))).toEqual([]);
    });
  });
});
