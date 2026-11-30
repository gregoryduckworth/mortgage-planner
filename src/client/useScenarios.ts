import { useCallback, useEffect, useRef, useState } from "react";
import type { PlanFile } from "../shared/plan.js";
import { createSaver, type SaveStatus } from "./saver.js";
import { browserStorage, type Storage } from "./storage.js";

export type { SaveStatus } from "./saver.js";

/**
 * Loads plans from this browser and saves each edit shortly after it's made (see createSaver). Also
 * reports when the saved copy couldn't be read and the example was loaded instead.
 */
export function useScenarios(storage?: Storage) {
  const [store] = useState(() => storage ?? browserStorage());
  const [file, setFile] = useState<PlanFile | null>(null);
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
        setError(`Couldn't load your plans: ${e.message}.`);
      });
    return () => {
      cancelled = true;
    };
  }, [loadAttempt, store]);

  useEffect(() => {
    const current = saver.current!;
    const pageHide = () => current.pageClosing();
    window.addEventListener("pagehide", pageHide);
    return () => window.removeEventListener("pagehide", pageHide);
  }, []);

  useEffect(() => () => saver.current?.dispose(), []);

  const update = useCallback((change: (current: PlanFile) => PlanFile) => {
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
