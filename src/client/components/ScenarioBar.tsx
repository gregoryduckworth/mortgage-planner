import type { Scenario } from "../../shared/schema.js";

interface Props {
  scenarios: Scenario[];
  activeId: string | undefined;
  compared: string[];
  maxCompared: number;
  onSelect: (id: string) => void;
  onToggleCompared: (id: string) => void;
  onAdd: () => void;
}

/** Each scenario: a tick box to include it in the comparison, and its name to open it for editing. */
export function ScenarioBar({ scenarios, activeId, compared, maxCompared, onSelect, onToggleCompared, onAdd }: Props) {
  const full = compared.length >= maxCompared;
  return (
    <nav className="scenario-bar" aria-label="Scenarios" data-tour="scenarios">
      <ul>
        {scenarios.map((s) => {
          const isCompared = compared.includes(s.id);
          return (
            <li key={s.id} className={s.id === activeId ? "scenario-tab is-active" : "scenario-tab"}>
              <input
                type="checkbox"
                className="swatch-check"
                style={{ "--swatch": `var(--series-${s.colorSlot})` } as React.CSSProperties}
                checked={isCompared}
                disabled={!isCompared && full}
                onChange={() => onToggleCompared(s.id)}
                aria-label={`Compare ${s.name}`}
                title={!isCompared && full ? `You can compare up to ${maxCompared} scenarios` : undefined}
              />
              <button type="button" onClick={() => onSelect(s.id)} aria-current={s.id === activeId ? "true" : undefined}>
                {s.name || "Untitled"}
              </button>
            </li>
          );
        })}
      </ul>
      <button type="button" className="button button-quiet" onClick={onAdd}>
        New scenario
      </button>
      <p className="scenario-hint">Tick the scenarios to compare. Select a name to edit it.</p>
    </nav>
  );
}
