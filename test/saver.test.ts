import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSaver, type SaveStatus } from "../src/client/saver.js";
import type { ScenarioFile } from "../src/shared/schema.js";
import { seedFile } from "../src/shared/seed.js";

const named = (name: string): ScenarioFile => ({ ...seedFile, scenarios: seedFile.scenarios.map((s) => ({ ...s, name })) });
const nameOf = (data: ScenarioFile) => data.scenarios[0]?.name;

/** A send stub whose saves stay in flight until the test settles them. */
function controllableSend() {
  const calls: { name: string | undefined; seq: number; closing: boolean; settle: (ok: boolean) => void }[] = [];
  const send = vi.fn(
    (data: ScenarioFile, seq: number, { closing }: { closing: boolean }) =>
      new Promise<void>((resolve, reject) => {
        calls.push({ name: nameOf(data), seq, closing, settle: (ok) => (ok ? resolve() : reject(new Error("offline"))) });
      }),
  );
  return { send, calls };
}

describe("createSaver", () => {
  let statuses: SaveStatus[];
  const onStatus = (status: SaveStatus) => statuses.push(status);

  beforeEach(() => {
    vi.useFakeTimers();
    statuses = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends an edit after the pause, then reports it saved", async () => {
    const { send, calls } = controllableSend();
    const saver = createSaver({ send, onStatus });
    saver.loaded(named("loaded"));

    saver.edit(named("edited"));
    await vi.advanceTimersByTimeAsync(500);
    calls[0]?.settle(true);
    await vi.runAllTimersAsync();

    expect({ sent: calls.map((c) => c.name), statuses }).toEqual({ sent: ["edited"], statuses: ["saved", "unsaved", "saving", "saved"] });
  });

  it("waits for a save on its way, then sends only the newest edits", async () => {
    const { send, calls } = controllableSend();
    const saver = createSaver({ send, onStatus });
    saver.loaded(named("loaded"));
    saver.edit(named("first"));
    await vi.advanceTimersByTimeAsync(500);

    saver.edit(named("second"));
    saver.edit(named("third"));
    await vi.advanceTimersByTimeAsync(500);
    const inFlightWhileFirstPending = calls.length;
    calls[0]?.settle(true);
    await vi.advanceTimersByTimeAsync(0);

    expect({ inFlightWhileFirstPending, sent: calls.map((c) => c.name) }).toEqual({ inFlightWhileFirstPending: 1, sent: ["first", "third"] });
  });

  it("reports an error when a save fails, and sends the latest edits on retry", async () => {
    const { send, calls } = controllableSend();
    const saver = createSaver({ send, onStatus });
    saver.loaded(named("loaded"));
    saver.edit(named("edited"));
    await vi.advanceTimersByTimeAsync(500);
    calls[0]?.settle(false);
    await vi.advanceTimersByTimeAsync(0);
    const afterFailure = statuses.at(-1);

    void saver.flush();

    expect({ afterFailure, retried: calls[1]?.name }).toEqual({ afterFailure: "error", retried: "edited" });
  });

  it("won't let a reload replace edits that haven't been saved", () => {
    const { send } = controllableSend();
    const saver = createSaver({ send, onStatus });
    saver.loaded(named("loaded"));
    saver.edit(named("edited"));

    const accepted = saver.loaded(named("from server"));

    expect({ accepted, latest: nameOf(saver.latest()!) }).toEqual({ accepted: false, latest: "edited" });
  });

  it("sends the newest edits as the page closes, even with a save on its way", async () => {
    const { send, calls } = controllableSend();
    const saver = createSaver({ send, onStatus });
    saver.loaded(named("loaded"));
    saver.edit(named("first"));
    await vi.advanceTimersByTimeAsync(500);
    saver.edit(named("last"));

    saver.pageClosing();

    expect(calls.map(({ name, seq, closing }) => ({ name, seq, closing }))).toEqual([
      { name: "first", seq: 1, closing: false },
      { name: "last", seq: 2, closing: true },
    ]);
  });

  it("sends nothing as the page closes when everything is saved", () => {
    const { send } = controllableSend();
    const saver = createSaver({ send, onStatus });
    saver.loaded(named("loaded"));

    saver.pageClosing();

    expect(send).not.toHaveBeenCalled();
  });
});
