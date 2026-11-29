import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildApp } from "./app.js";
import { createStore } from "./store.js";

const port = Number(process.env.PORT ?? 3000);
const dataDir = process.env.DATA_DIR ?? join(process.cwd(), "data");
// Built layout: dist/server/server/main.js and dist/client.
const clientDir = join(dirname(fileURLToPath(import.meta.url)), "../../client");

const app = await buildApp(createStore(dataDir), {
  clientDir: existsSync(clientDir) ? clientDir : undefined,
  logger: true,
});

await app.listen({ port, host: "0.0.0.0" });
