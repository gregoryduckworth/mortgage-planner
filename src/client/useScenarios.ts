import { useCallback, useEffect, useRef, useState } from "react";
import { CLIENT_ID_HEADER, RECOVERED_HEADER, SAVE_SEQ_HEADER } from "../shared/api.js";
import type { ScenarioFile } from "../shared/schema.js";
import { newId } from "./format.js";
import { createSaver, type SaveStatus } from "./saver.js";

export type { SaveStatus } from "./saver.js";

/** Browsers refuse a keepalive request (one that outlives the page) with a body over 64KB. */
const KEEPALIVE_LIMIT_BYTES = 60_000;

const sizeOf = (data: ScenarioFile): number => new TextEncoder().encode(JSON.stringify(data)).length;

/**
 * Loads scenarios from the server and saves each edit shortly after it's made (see createSaver).
 * Also reports when the saved file couldn't be read and the example was loaded instead.
 */
export function useScenarios() {
  const [file, setFile] = useState<ScenarioFile | null>(null);
  const [status, setStatus] = useState<SaveStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [recoveredFrom, setRecoveredFrom] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const saver = useRef<ReturnType<typeof createSaver> | null>(null);
  if (!saver.current) {
    const clientId = newId();
    saver.current = createSaver({
      onStatus: (next, message) => {
        setStatus(next);
        setError(message);
      },
      async send(data, seq, { closing }) {
        const body = JSON.stringify(data);
        const response = await fetch("/api/scenarios", {
          method: "PUT",
          headers: { "content-type": "application/json", [CLIENT_ID_HEADER]: clientId, [SAVE_SEQ_HEADER]: String(seq) },
          body,
          keepalive: closing && sizeOf(data) <= KEEPALIVE_LIMIT_BYTES,
        });
        if (!response.ok) throw new Error(`the server answered ${response.status}`);
      },
    });
  }

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setError(null);
    fetch("/api/scenarios")
      .then(async (response) => {
        if (!response.ok) throw new Error(`the server answered ${response.status}`);
        const data = (await response.json()) as ScenarioFile;
        // A hot reload runs this again: keep edits the server hasn't got yet.
        if (cancelled || !saver.current?.loaded(data)) return;
        setFile(data);
        setRecoveredFrom(response.headers.get(RECOVERED_HEADER));
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setStatus("error");
        setError(`Couldn't load your scenarios: ${e.message}.`);
      });
    return () => {
      cancelled = true;
    };
  }, [loadAttempt]);

  useEffect(() => {
    const current = saver.current!;
    // Too big to send as the page closes: ask the browser to warn, and try to save normally.
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!current.hasUnsaved() || !file || sizeOf(file) <= KEEPALIVE_LIMIT_BYTES) return;
      event.preventDefault();
      void current.flush();
    };
    const pageHide = () => current.pageClosing();
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("pagehide", pageHide);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("pagehide", pageHide);
    };
  }, [file]);

  useEffect(() => () => saver.current?.dispose(), []);

  const update = useCallback((change: (current: ScenarioFile) => ScenarioFile) => {
    const base = saver.current!.latest();
    if (!base) return;
    const next = change(base);
    saver.current!.edit(next);
    setFile(next);
  }, []);

  const retry = useCallback(() => {
    if (file) void saver.current!.flush();
    else setLoadAttempt((n) => n + 1);
  }, [file]);

  const dismissRecovered = useCallback(() => setRecoveredFrom(null), []);

  return { file, status, error, update, retry, recoveredFrom, dismissRecovered };
}
