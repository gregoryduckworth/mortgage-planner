import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildApp } from "../src/server/app.js";
import { createStore } from "../src/server/store.js";
import { CLIENT_ID_HEADER, RECOVERED_HEADER, SAVE_SEQ_HEADER } from "../src/shared/api.js";
import { seedFile } from "../src/shared/seed.js";

/** Integration tests: the API, through Fastify's inject, over a store in a temporary directory. */
describe("/api/scenarios", () => {
  let dir: string;
  const app = () => buildApp(createStore(dir));

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "mortgage-api-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("returns the example scenarios on first run", async () => {
    const response = await (await app()).inject({ method: "GET", url: "/api/scenarios" });

    expect(response.json()).toEqual(seedFile);
  });

  it("says where an unreadable file was moved", async () => {
    await writeFile(join(dir, "scenarios.json"), "{ not json");

    const response = await (await app()).inject({ method: "GET", url: "/api/scenarios" });

    expect(response.headers[RECOVERED_HEADER]).toMatch(/^scenarios\.broken-.+\.json$/);
  });

  it("rejects scenarios that don't match the schema", async () => {
    const response = await (await app()).inject({ method: "PUT", url: "/api/scenarios", payload: { version: 2, scenarios: "nope" } });

    expect(response.statusCode).toBe(400);
  });

  it("saves valid scenarios so the next read returns them", async () => {
    const server = await app();
    const renamed = { ...seedFile, scenarios: seedFile.scenarios.map((s) => ({ ...s, name: "Renamed" })) };

    await server.inject({ method: "PUT", url: "/api/scenarios", payload: renamed });
    const response = await server.inject({ method: "GET", url: "/api/scenarios" });

    expect(response.json().scenarios[0].name).toBe("Renamed");
  });

  it("reports a save from a tab that has already saved something newer as superseded", async () => {
    const server = await app();
    const put = (seq: number) =>
      server.inject({ method: "PUT", url: "/api/scenarios", payload: seedFile, headers: { [CLIENT_ID_HEADER]: "tab", [SAVE_SEQ_HEADER]: String(seq) } });
    await put(2);

    const response = await put(1);

    expect(response.json()).toEqual({ saved: false, superseded: true });
  });
});
