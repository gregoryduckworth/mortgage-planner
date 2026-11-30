import { useCallback, useMemo, useRef, useState, type ChangeEvent } from "react";
import { DEFAULT_SETTINGS, resolve, type Plan, type PlanFile } from "../shared/plan.js";
import type { Scenario } from "../shared/schema.js";
import { simulate, withoutOverpayments, type SimulationResult } from "../shared/simulate.js";
import { BalanceChart } from "./components/BalanceChart.js";
import { ComparisonStrip } from "./components/ComparisonStrip.js";
import { ScenarioBar } from "./components/ScenarioBar.js";
import { ScenarioEditor, type EditorTab } from "./components/ScenarioEditor.js";
import { Tour } from "./components/Tour.js";
import { YearTable } from "./components/YearTable.js";
import { MAX_COMPARED, toggleInComparison } from "./comparison.js";
import { newId } from "./format.js";
import { planFileText, PLANS_FILE_NAME, readPlanFile } from "./storage.js";
import { TOUR_STEPS } from "./tourSteps.js";
import { useScenarios } from "./useScenarios.js";

export interface Simulated {
  /** The scenario as the calculations take it. */
  scenario: Scenario;
  result: SimulationResult;
  /** The same scenario without overpayments, to show what overpaying saves. */
  baseline: SimulationResult;
}


function freeColorSlot(scenarios: Plan[]): number {
  const used = new Set(scenarios.map((s) => s.colorSlot));
  for (let slot = 0; slot < 8; slot++) if (!used.has(slot)) return slot;
  return scenarios.length % 8;
}

function blankScenario(scenarios: Plan[]): Plan {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  return {
    id: newId(),
    name: `Scenario ${scenarios.length + 1}`,
    colorSlot: freeColorSlot(scenarios),
    startYear: year,
    startMonth: month,
    parts: [{ id: newId(), name: "Part 1", started: { month, year }, amount: 200_000, annualRate: 0.045 }],
    overpayments: [],
    allocation: "highest-rate-first",
    ...DEFAULT_SETTINGS,
  };
}

/** Offers the plans as a file to keep. */
function savePlansFile(file: PlanFile) {
  const url = URL.createObjectURL(new Blob([planFileText(file)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = PLANS_FILE_NAME;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function App() {
  const { file, status, error, update, retry, recoveredFrom, dismissRecovered } = useScenarios();
  const [fileNotice, setFileNotice] = useState<{ error: boolean; text: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [touring, setTouring] = useState(false);
  const [editorTab, setEditorTab] = useState<EditorTab>("mortgage");
  const tourButton = useRef<HTMLButtonElement>(null);
  const endTour = useCallback(() => {
    setTouring(false);
    tourButton.current?.focus();
  }, []);

  const simulated = useMemo(() => {
    const map = new Map<string, Simulated>();
    for (const plan of file?.scenarios ?? []) {
      const scenario = resolve(plan);
      map.set(plan.id, { scenario, result: simulate(scenario), baseline: simulate(withoutOverpayments(scenario)) });
    }
    return map;
  }, [file]);

  if (!file) {
    return (
      <main className="page">
        <h1 className="title">Mortgage planner</h1>
        {status === "error" ? (
          <p className="notice notice-error" role="alert">
            {error}{" "}
            <button type="button" className="link-button" onClick={retry}>
              Try again
            </button>
          </p>
        ) : (
          <p className="notice">Loading your scenarios…</p>
        )}
      </main>
    );
  }

  const scenarios = file.scenarios;
  const active = scenarios.find((s) => s.id === activeId) ?? scenarios[0];
  const compared = file.compared
    .map((id) => simulated.get(id))
    .filter((s): s is Simulated => s !== undefined);

  const addScenario = (scenario: Plan) => {
    update((f) => ({
      ...f,
      scenarios: [...f.scenarios, scenario],
      compared: f.compared.length < MAX_COMPARED ? [...f.compared, scenario.id] : f.compared,
    }));
    setActiveId(scenario.id);
  };

  const duplicate = (scenario: Plan) =>
    addScenario({
      ...structuredClone(scenario),
      id: newId(),
      name: `${scenario.name} (copy)`,
      colorSlot: freeColorSlot(scenarios),
    });

  const remove = (id: string) => {
    update((f) => ({
      ...f,
      scenarios: f.scenarios.filter((s) => s.id !== id),
      compared: f.compared.filter((c) => c !== id),
    }));
    setActiveId(null);
  };

  const toggleCompared = (id: string) => update((f) => ({ ...f, compared: toggleInComparison(f.compared, id) }));

  const change = (next: Plan) =>
    update((f) => ({ ...f, scenarios: f.scenarios.map((s) => (s.id === next.id ? next : s)) }));

  /** Replaces the plans with those in a file, once it's read and the replacement confirmed. */
  const openPlansFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    event.target.value = "";
    if (!chosen) return;
    let opened: PlanFile;
    try {
      opened = readPlanFile(await chosen.text());
    } catch (e) {
      setFileNotice({ error: true, text: `Couldn't open “${chosen.name}”. ${(e as Error).message}` });
      return;
    }
    const count = opened.scenarios.length;
    if (!window.confirm(`Replace the plans in this browser with the ${count} ${count === 1 ? "scenario" : "scenarios"} in “${chosen.name}”?`)) return;
    update(() => opened);
    setActiveId(null);
    setFileNotice({ error: false, text: `Opened “${chosen.name}”.` });
  };

  return (
    <main className="page">
      <header className="masthead">
        <h1 className="title">Mortgage planner</h1>
        <div className="masthead-actions">
          <SaveState status={status} error={error} onRetry={retry} />
          <button type="button" className="button button-quiet button-small" onClick={() => savePlansFile(file)}>
            Save to a file
          </button>
          <button type="button" className="button button-quiet button-small" onClick={() => fileInput.current?.click()}>
            Open a file
          </button>
          <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={openPlansFile} />
          {active && (
            <button ref={tourButton} type="button" className="button button-quiet button-small" onClick={() => setTouring(true)}>
              Start tour
            </button>
          )}
        </div>
      </header>
      {touring && <Tour steps={TOUR_STEPS} onClose={endTour} onShowTab={setEditorTab} />}

      {fileNotice && (
        <p className={fileNotice.error ? "notice notice-error notice-action" : "notice notice-action"} role={fileNotice.error ? "alert" : "status"}>
          {fileNotice.text}{" "}
          <button type="button" className="link-button" onClick={() => setFileNotice(null)}>
            Dismiss
          </button>
        </p>
      )}

      {recoveredFrom && (
        <p className="notice notice-error notice-action" role="alert">
          Your saved scenarios couldn’t be read, so you’re seeing the example plan.{" "}
          The old copy was kept in this browser’s storage as “{recoveredFrom}”.{" "}
          <button type="button" className="link-button" onClick={dismissRecovered}>
            Dismiss
          </button>
        </p>
      )}

      <ScenarioBar
        scenarios={scenarios}
        activeId={active?.id}
        compared={file.compared}
        maxCompared={MAX_COMPARED}
        onSelect={setActiveId}
        onToggleCompared={toggleCompared}
        onAdd={() => addScenario(blankScenario(scenarios))}
      />

      {active ? (
        <>
          <div className="workspace">
            <section className={compared.length <= 2 ? "results results-sticky" : "results"} aria-label="Results">
              {!file.compared.includes(active.id) && (
                <p className="notice notice-action">
                  “{active.name || "Untitled"}” isn’t in the comparison, so its results aren’t shown.{" "}
                  {file.compared.length >= MAX_COMPARED ? (
                    <>You can compare up to {MAX_COMPARED} scenarios. Untick one above to make room.</>
                  ) : (
                    <button type="button" className="link-button" onClick={() => toggleCompared(active.id)}>
                      Compare it
                    </button>
                  )}
                </p>
              )}
              {compared.length > 0 && (
                <>
                  <ComparisonStrip items={compared} />
                  <BalanceChart items={compared} />
                </>
              )}
            </section>
            <ScenarioEditor
              key={active.id}
              plan={active}
              tab={editorTab}
              onTabChange={setEditorTab}
              onChange={change}
              onDuplicate={() => duplicate(active)}
              onDelete={() => remove(active.id)}
              touring={touring}
            />
          </div>
          <YearTable key={active.id} item={simulated.get(active.id)!} />
        </>
      ) : (
        <p className="notice">You have no scenarios yet. Add one to start planning.</p>
      )}
    </main>
  );
}

function SaveState({ status, error, onRetry }: { status: string; error: string | null; onRetry: () => void }) {
  if (status === "error") {
    return (
      <p className="save-state save-state-error" role="alert">
        {error} <button type="button" className="link-button" onClick={onRetry}>Try again</button>
      </p>
    );
  }
  return (
    <p className="save-state" aria-live="polite">
      {status === "saving" || status === "unsaved" ? "Saving…" : "Saved in this browser"}
    </p>
  );
}
