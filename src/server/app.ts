import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { CLIENT_ID_HEADER, RECOVERED_HEADER, SAVE_SEQ_HEADER } from "../shared/api.js";
import { ScenarioFileSchema } from "../shared/schema.js";
import type { SaveOrigin, Store } from "./store.js";

interface Options {
  /** The built client to serve, if there is one. */
  clientDir?: string;
  logger?: boolean;
}

/** A save's tab and sequence number, from its headers; ignored unless both are well formed. */
function saveOrigin(headers: Record<string, string | string[] | undefined>): SaveOrigin | undefined {
  const client = headers[CLIENT_ID_HEADER];
  const seq = Number(headers[SAVE_SEQ_HEADER]);
  if (typeof client !== "string" || client.length === 0 || client.length > 64) return undefined;
  if (!Number.isSafeInteger(seq) || seq < 1) return undefined;
  return { client, seq };
}

export async function buildApp(store: Store, { clientDir, logger = false }: Options = {}) {
  const app = Fastify({ logger });

  app.get("/healthz", async () => ({ ok: true }));

  app.get("/api/scenarios", async (request, reply) => {
    const { data, recoveredFrom } = await store.read();
    if (recoveredFrom) {
      request.log.warn({ recoveredFrom }, "saved scenarios couldn't be read; moved aside and started from the example");
      reply.header(RECOVERED_HEADER, recoveredFrom);
    }
    return data;
  });

  app.put("/api/scenarios", async (request, reply) => {
    const parsed = ScenarioFileSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid scenarios", issues: parsed.error.issues });
    }
    const result = await store.write(parsed.data, saveOrigin(request.headers));
    return { saved: result === "saved", superseded: result === "superseded" };
  });

  if (clientDir) await app.register(fastifyStatic, { root: clientDir });

  return app;
}
