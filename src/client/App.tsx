import { useCallback, useMemo, useRef, useState } from "react";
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
import { TOUR_STEPS } from "./tourSteps.js";
import { useScenarios } from "./useScenarios.js";

export interface Simulated {
  scenario: Scenario;
  result: SimulationResult;
  /** The same scenario without overpayments, to show what overpaying saves. */
  baseline: SimulationResult;
}


function freeColorSlot(scenarios: Scenario[]): number {
  const used = new Set(scenarios.map((s) => s.colorSlot));
  for (let slot = 0; slot < 8; slot++) if (!used.has(slot)) return slot;
  return scenarios.length % 8;
}

function blankScenario(scenarios: Scenario[]): Scenario {
  const now = new Date();
  return {
    id: newId(),
    name: `Scenario ${scenarios.length + 1}`,
    colorSlot: freeColorSlot(scenarios),
    startYear: now.getFullYear(),
    startMonth: now.getMonth() + 1,
    parts: [{ id: newId(), name: "Part 1", amount: 200_000, annualRate: 0.045, termYears: 25, rateChanges: [] }],
    overpayments: [],
    allocation: "highest-rate-first",
    whenPartClears: "redirect",
  };
}

export function App() {
  const { file, status, error, update, retry, recoveredFrom, dismissRecovered, savedIn } = useScenarios();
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
    for (const scenario of file?.scenarios ?? []) {
      map.set(scenario.id, { scenario, result: simulate(scenario), baseline: simulate(withoutOverpayments(scenario)) });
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

  const addScenario = (scenario: Scenario) => {
    update((f) => ({
      ...f,
      scenarios: [...f.scenarios, scenario],
      compared: f.compared.length < MAX_COMPARED ? [...f.compared, scenario.id] : f.compared,
    }));
    setActiveId(scenario.id);
  };

  const duplicate = (scenario: Scenario) =>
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

  const change = (next: Scenario) =>
    update((f) => ({ ...f, scenarios: f.scenarios.map((s) => (s.id === next.id ? next : s)) }));

  return (
    <main className="page">
      <header className="masthead">
        <h1 className="title">Mortgage planner</h1>
        <div className="masthead-actions">
          <SaveState status={status} error={error} onRetry={retry} savedIn={savedIn} />
          {active && (
            <button ref={tourButton} type="button" className="button button-quiet button-small" onClick={() => setTouring(true)}>
              Start tour
            </button>
          )}
        </div>
      </header>
      {touring && <Tour steps={TOUR_STEPS} onClose={endTour} onShowTab={setEditorTab} />}

      {recoveredFrom && (
        <p className="notice notice-error notice-action" role="alert">
          Your saved scenarios couldn’t be read, so you’re seeing the example plan.{" "}
          {savedIn === "server"
            ? `The old file was kept as “${recoveredFrom}” in the data folder.`
            : `The old copy was kept in this browser’s storage as “${recoveredFrom}”.`}{" "}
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
              scenario={active}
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

function SaveState({ status, error, onRetry, savedIn }: { status: string; error: string | null; onRetry: () => void; savedIn: "server" | "browser" }) {
  if (status === "error") {
    return (
      <p className="save-state save-state-error" role="alert">
        {error} <button type="button" className="link-button" onClick={onRetry}>Try again</button>
      </p>
    );
  }
  return (
    <p className="save-state" aria-live="polite">
      {status === "saving" || status === "unsaved" ? "Saving…" : savedIn === "browser" ? "Saved in this browser" : "All changes saved"}
    </p>
  );
}
