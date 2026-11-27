import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { ScenarioFileSchema } from "../shared/schema.js";
import { createStore } from "./store.js";

const port = Number(process.env.PORT ?? 3000);
const dataDir = process.env.DATA_DIR ?? join(process.cwd(), "data");
// Built layout: dist/server/server/main.js and dist/client.
const clientDir = join(dirname(fileURLToPath(import.meta.url)), "../../client");

const app = Fastify({ logger: true });
const store = createStore(dataDir);

app.get("/healthz", async () => ({ ok: true }));

app.get("/api/scenarios", async () => store.read());

app.put("/api/scenarios", async (request, reply) => {
  const parsed = ScenarioFileSchema.safeParse(request.body);
  if (!parsed.success) {
    return reply.code(400).send({ error: "Invalid scenarios", issues: parsed.error.issues });
  }
  await store.write(parsed.data);
  return { saved: true };
});

if (existsSync(clientDir)) {
  await app.register(fastifyStatic, { root: clientDir });
}

await app.listen({ port, host: "0.0.0.0" });
