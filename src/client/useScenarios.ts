import { useCallback, useEffect, useRef, useState } from "react";
import type { ScenarioFile } from "../shared/schema.js";
import { createSaver, type SaveStatus } from "./saver.js";
import { defaultStorage, sizeOf, type Storage } from "./storage.js";

export type { SaveStatus } from "./saver.js";

/** Browsers refuse a keepalive request (one that outlives the page) with a body over 64KB. */
const KEEPALIVE_LIMIT_BYTES = 60_000;

/**
 * Loads scenarios from where they're kept (the server, or this browser in the GitHub Pages build) and
 * saves each edit shortly after it's made (see createSaver). Also reports when the saved copy couldn't
 * be read and the example was loaded instead.
 */
export function useScenarios(storage?: Storage) {
  const [store] = useState(() => storage ?? defaultStorage());
  const [file, setFile] = useState<ScenarioFile | null>(null);
  const [status, setStatus] = useState<SaveStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [recoveredFrom, setRecoveredFrom] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const saver = useRef<ReturnType<typeof createSaver> | null>(null);
  if (!saver.current) {
    saver.current = createSaver({
      onStatus: (next, message) => {
        setStatus(next);
        setError(message);
      },
      send: (data, seq, options) => store.save(data, seq, options),
    });
  }

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setError(null);
    store
      .load()
      .then(({ file: data, recoveredFrom: kept }) => {
        // A hot reload runs this again: keep edits that haven't been saved yet.
        if (cancelled || !saver.current?.loaded(data)) return;
        setFile(data);
        setRecoveredFrom(kept);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setStatus("error");
        setError(`Couldn't load your scenarios: ${e.message}.`);
      });
    return () => {
      cancelled = true;
    };
  }, [loadAttempt, store]);

  useEffect(() => {
    const current = saver.current!;
    // Too big to send to the server as the page closes: ask the browser to warn, and try to save
    // normally. Saving in the browser is immediate, so it never needs this.
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (store.kind !== "server" || !current.hasUnsaved() || !file || sizeOf(file) <= KEEPALIVE_LIMIT_BYTES) return;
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
  }, [file, store]);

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

  return { file, status, error, update, retry, recoveredFrom, dismissRecovered, savedIn: store.kind };
}
