import { useCallback, useEffect, useRef, useState } from "react";
import type { ScenarioFile } from "../shared/schema.js";

/** "unsaved": an edit is waiting for the short pause before it's sent. */
export type SaveStatus = "loading" | "saved" | "unsaved" | "saving" | "error";

const SAVE_DELAY_MS = 500;

async function request(method: "GET" | "PUT", body?: ScenarioFile): Promise<Response> {
  const response = await fetch("/api/scenarios", {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw new Error(`the server answered ${response.status}`);
  return response;
}

/**
 * Loads scenarios from the server and saves each edit shortly after it's made. Saves go one at a
 * time, always sending the newest edits, so an older save can never land after a newer one.
 */
export function useScenarios() {
  const [file, setFile] = useState<ScenarioFile | null>(null);
  const [status, setStatus] = useState<SaveStatus>("loading");
  const [error, setError] = useState<string | null>(null);

  // The newest edits, numbered, and the newest number the server has confirmed.
  const current = useRef<ScenarioFile | null>(null);
  const editVersion = useRef(0);
  const savedVersion = useRef(0);
  const inFlight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hasUnsaved = () => editVersion.current > savedVersion.current;

  useEffect(() => {
    let cancelled = false;
    request("GET")
      .then((r) => r.json())
      .then((data: ScenarioFile) => {
        // A hot reload runs this again: keep edits the server hasn't got yet.
        if (cancelled || hasUnsaved()) return;
        current.current = data;
        setFile(data);
        setStatus("saved");
      })
      .catch((e: Error) => {
        if (cancelled) return;
        setStatus("error");
        setError(`Couldn't load your scenarios: ${e.message}.`);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const flush = useCallback(async function flush(): Promise<void> {
    clearTimeout(timer.current);
    const data = current.current;
    // A save already on its way sends again when it finishes if there are newer edits.
    if (!data || !hasUnsaved() || inFlight.current) return;
    const version = editVersion.current;
    inFlight.current = true;
    setStatus("saving");
    try {
      await request("PUT", data);
      savedVersion.current = Math.max(savedVersion.current, version);
      setError(null);
    } catch (e) {
      setStatus("error");
      setError(`Changes not saved: ${(e as Error).message}.`);
      return;
    } finally {
      inFlight.current = false;
    }
    if (hasUnsaved()) await flush();
    else setStatus("saved");
  }, []);

  const update = useCallback(
    (change: (current: ScenarioFile) => ScenarioFile) => {
      if (!current.current) return;
      const next = change(current.current);
      current.current = next;
      editVersion.current += 1;
      setFile(next);
      setStatus((s) => (s === "error" ? s : "unsaved"));
      clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );

  // Closing or leaving the page mid-pause would drop the last edit; send it on the way out.
  useEffect(() => {
    const sendNow = () => {
      if (!current.current || !hasUnsaved()) return;
      clearTimeout(timer.current);
      void fetch("/api/scenarios", {
        method: "PUT",
        keepalive: true,
        headers: { "content-type": "application/json" },
        body: JSON.stringify(current.current),
      }).catch(() => undefined);
    };
    window.addEventListener("pagehide", sendNow);
    return () => {
      window.removeEventListener("pagehide", sendNow);
      clearTimeout(timer.current);
    };
  }, []);

  const retry = useCallback(() => void flush(), [flush]);

  return { file, status, error, update, retry };
}
