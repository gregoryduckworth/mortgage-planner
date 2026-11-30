import { useMemo, useState, type KeyboardEvent } from "react";
import { resolve, type Plan, type PlanPart } from "../../shared/plan.js";
import { simulate } from "../../shared/simulate.js";
import { newId } from "../format.js";
import { MonthYearField } from "./MonthYearField.js";
import { OverpaymentsPanel, useAllowance } from "./OverpaymentsPanel.js";
import { PartRow } from "./PartEditor.js";
import { SettingsPanel } from "./SettingsPanel.js";

/** The editor's sections, one tab each. */
export type EditorTab = "mortgage" | "overpayments" | "settings";

interface Props {
  plan: Plan;
  tab: EditorTab;
  onTabChange: (tab: EditorTab) => void;
  onChange: (plan: Plan) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  /** While the tour runs a part is kept open, so its steps have something to point at. */
  touring?: boolean;
}

const EDITOR_TABS: { id: EditorTab; label: string }[] = [
  { id: "mortgage", label: "Mortgage" },
  { id: "overpayments", label: "Overpayments" },
  { id: "settings", label: "Settings" },
];

/**
 * The tabs along the top of the editor. The arrow keys, Home and End move between them, as for any
 * set of tabs. `alert` marks the Overpayments tab when a year goes over the allowance.
 */
function EditorTabs({ tab, onTabChange, alert }: { tab: EditorTab; onTabChange: (tab: EditorTab) => void; alert: boolean }) {
  const select = (next: EditorTab) => {
    onTabChange(next);
    document.getElementById(`editor-tab-${next}`)?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const at = EDITOR_TABS.findIndex((t) => t.id === tab);
    const to =
      event.key === "ArrowRight" ? (at + 1) % EDITOR_TABS.length
      : event.key === "ArrowLeft" ? (at - 1 + EDITOR_TABS.length) % EDITOR_TABS.length
      : event.key === "Home" ? 0
      : event.key === "End" ? EDITOR_TABS.length - 1
      : null;
    if (to === null) return;
    event.preventDefault();
    select(EDITOR_TABS[to]!.id);
  };

  return (
    <div className="editor-tabs" role="tablist" aria-label="Scenario sections" onKeyDown={onKeyDown}>
      {EDITOR_TABS.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          id={`editor-tab-${t.id}`}
          aria-selected={tab === t.id}
          aria-controls={`editor-panel-${t.id}`}
          tabIndex={tab === t.id ? 0 : -1}
          className="editor-tab"
          onClick={() => onTabChange(t.id)}
        >
          {t.label}
          {t.id === "overpayments" && alert && (
            <>
              <span className="tab-alert" aria-hidden="true" />
              <span className="visually-hidden">, over the allowance</span>
            </>
          )}
        </button>
      ))}
    </div>
  );
}

/** A new part: a mortgage taken out at the scenario's first payment. */
const newPart = (plan: Plan): PlanPart => ({
  id: newId(),
  name: `Part ${plan.parts.length + 1}`,
  started: { month: plan.startMonth, year: plan.startYear },
  amount: 50_000,
  annualRate: 0.045,
});

export function ScenarioEditor({ plan, tab, onTabChange, onChange, onDuplicate, onDelete, touring = false }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (next: Partial<Plan>) => onChange({ ...plan, ...next });
  const scenario = useMemo(() => resolve(plan), [plan]);
  const result = useMemo(() => simulate(scenario), [scenario]);
  const allowance = useAllowance(scenario, result);

  const setPart = (id: string, next: Partial<PlanPart>) => set({ parts: plan.parts.map((p) => (p.id === id ? { ...p, ...next } : p)) });
  // The open part: the one last opened, or the first if that one's gone (removed, or another
  // scenario). "none" once it's closed, leaving them all closed. `focus` is the part whose
  // open/close control takes focus after opening or closing it.
  const [opened, setOpened] = useState<{ id: string | null; focus: string | null }>({ id: null, focus: null });
  const firstId = plan.parts[0]?.id ?? null;
  const openId = opened.id === "none" ? (touring ? firstId : null) : plan.parts.some((p) => p.id === opened.id) ? opened.id : firstId;
  const addPart = () => {
    const part = newPart(plan);
    set({ parts: [...plan.parts, part] });
    setOpened({ id: part.id, focus: part.id });
  };

  return (
    <section className="editor" aria-labelledby="editor-title">
      <div className="editor-head">
        <h2 id="editor-title" className="section-title">
          Edit scenario
        </h2>
        <button type="button" className="button button-quiet" onClick={onDuplicate} data-tour="duplicate">
          Duplicate
        </button>
      </div>

      <EditorTabs tab={tab} onTabChange={onTabChange} alert={allowance.breaches.length > 0} />
      <div role="tabpanel" id="editor-panel-mortgage" aria-labelledby="editor-tab-mortgage" hidden={tab !== "mortgage"} className="editor-panel">
        <div className="field-row" data-tour="basics">
          <label className="field field-wide">
            <span className="field-label">Name</span>
            <input className="field-input" value={plan.name} onChange={(e) => set({ name: e.target.value })} />
          </label>
          <MonthYearField label="First payment" month={plan.startMonth} year={plan.startYear} onChange={(month, year) => set({ startMonth: month, startYear: year })} />
        </div>

        <h3 className="group-title">Mortgage parts</h3>
        {plan.parts.length === 0 && <p className="hint">Add a part to give this scenario something to repay.</p>}
        <ol className="parts">
          {plan.parts.map((part, i) => (
            <PartRow
              key={part.id}
              part={part}
              plan={plan}
              scenario={scenario}
              resolved={scenario.parts[i]!}
              result={result}
              index={part.amount > 0 ? plan.parts.slice(0, i).filter((p) => p.amount > 0).length : null}
              inTour={part.id === openId}
              open={part.id === openId}
              focus={opened.focus === part.id}
              canRemove={plan.parts.length > 1}
              onOpen={() => setOpened({ id: part.id, focus: part.id })}
              onClose={() => setOpened({ id: "none", focus: part.id })}
              onChange={(next) => setPart(part.id, next)}
              onRemove={() => set({ parts: plan.parts.filter((p) => p.id !== part.id) })}
            />
          ))}
        </ol>
        <button type="button" className="button" onClick={addPart}>
          Add part
        </button>
      </div>
      <div role="tabpanel" id="editor-panel-overpayments" aria-labelledby="editor-tab-overpayments" hidden={tab !== "overpayments"} className="editor-panel">
        <OverpaymentsPanel plan={plan} scenario={scenario} result={result} allowance={allowance} onChange={set} />
      </div>
      <div role="tabpanel" id="editor-panel-settings" aria-labelledby="editor-tab-settings" hidden={tab !== "settings"} className="editor-panel">
        <SettingsPanel plan={plan} scenario={scenario} onChange={set} />
      </div>

      <div className="danger-zone">
        {confirmDelete ? (
          <p>
            Delete “{plan.name}”? This can’t be undone.{" "}
            <button type="button" className="button button-danger" onClick={onDelete}>
              Delete scenario
            </button>{" "}
            <button type="button" className="link-button" onClick={() => setConfirmDelete(false)}>
              Keep it
            </button>
          </p>
        ) : (
          <button type="button" className="link-button link-danger" onClick={() => setConfirmDelete(true)}>
            Delete scenario
          </button>
        )}
      </div>
    </section>
  );
}
