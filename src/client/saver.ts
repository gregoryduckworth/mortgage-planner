import type { ScenarioFile } from "../shared/schema.js";

/** "unsaved": an edit is waiting for the short pause before it's sent. */
export type SaveStatus = "loading" | "saved" | "unsaved" | "saving" | "error";

export interface SaverOptions {
  /** Sends the whole file; `seq` numbers the save within this tab. Rejects if it wasn't saved. */
  send: (data: ScenarioFile, seq: number, options: { closing: boolean }) => Promise<void>;
  onStatus: (status: SaveStatus, error: string | null) => void;
  delayMs?: number;
}

/**
 * Saves edits shortly after they're made, one save at a time and always the newest edits, so an
 * older save can never land after a newer one. Separate from React so the ordering can be tested.
 */
export function createSaver({ send, onStatus, delayMs = 500 }: SaverOptions) {
  let current: ScenarioFile | null = null;
  // Edits are numbered; savedVersion is the newest the server has confirmed.
  let editVersion = 0;
  let savedVersion = 0;
  let inFlight = false;
  let failed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const hasUnsaved = () => editVersion > savedVersion;

  async function flush(): Promise<void> {
    clearTimeout(timer);
    // A save already on its way sends again when it finishes if there are newer edits.
    if (!current || !hasUnsaved() || inFlight) return;
    const version = editVersion;
    inFlight = true;
    onStatus("saving", null);
    try {
      await send(current, version, { closing: false });
      savedVersion = Math.max(savedVersion, version);
      failed = false;
    } catch (e) {
      failed = true;
      onStatus("error", `Changes not saved: ${(e as Error).message}.`);
      return;
    } finally {
      inFlight = false;
    }
    if (hasUnsaved()) await flush();
    else onStatus("saved", null);
  }

  return {
    hasUnsaved,

    /** The newest file: loaded, or as last edited. */
    latest: (): ScenarioFile | null => current,

    /** The file loaded from the server. Ignored (returns false) if there are edits it would undo. */
    loaded(data: ScenarioFile): boolean {
      if (hasUnsaved()) return false;
      current = data;
      onStatus("saved", null);
      return true;
    },

    edit(next: ScenarioFile): void {
      current = next;
      editVersion += 1;
      if (!failed) onStatus("unsaved", null);
      clearTimeout(timer);
      timer = setTimeout(() => void flush(), delayMs);
    },

    flush,

    /** The page is closing: send any unsaved edits straight away, even if a save is on its way. */
    pageClosing(): void {
      if (!current || !hasUnsaved()) return;
      clearTimeout(timer);
      send(current, editVersion, { closing: true }).catch(() => undefined);
    },

    dispose(): void {
      clearTimeout(timer);
    },
  };
}
