import { useId } from "react";
import type { Plan } from "../../shared/plan.js";
import { baseRateAt, dealRate, DEFAULT_BASE_RATE, DEFAULT_SVR, monthAt, svrAt } from "../../shared/rates.js";
import type { BaseRateChange, Part, Scenario } from "../../shared/schema.js";
import { paidOffIndex, type SimulationResult } from "../../shared/simulate.js";
import { monthYear, newId, percent } from "../format.js";
import { addMonths, MonthYearField } from "./MonthYearField.js";
import { NumberField } from "./NumberField.js";

/** A rate rounded to a hundredth of a percent, as rates are quoted. */
export const quoted = (rate: number): number => Math.round(rate * 1e4) / 1e4;

/** What a tracker or variable part's rate comes to at the first payment, e.g. "3.75% base rate + 0.75% = 4.5%". */
export function RateNow({ scenario, part }: { scenario: Scenario; part: Part }) {
  const type = part.rateType ?? "fixed";
  if (type === "fixed") return null;
  const { year, month } = monthAt(scenario, 0);
  const rate = dealRate(scenario, part, year, month);
  const margin = percent(part.margin ?? 0);
  return (
    <p className="hint rate-now">
      {type === "tracker"
        ? `${percent(baseRateAt(scenario, year, month))} base rate + ${margin} = ${percent(rate)} to start with. It follows the base rate in Settings.`
        : `${percent(svrAt(scenario, year, month))} SVR − ${margin} = ${percent(rate)} to start with. It moves when the SVR does.`}
    </p>
  );
}

/**
 * The lender's SVR and the Bank of England base rate, with how the base rate may change. Shown when a
 * part pays the SVR after its deal, has a variable deal, or tracks the base rate.
 */
export function LenderRates({
  plan,
  uses,
  tracker,
  onChange,
}: {
  plan: Plan;
  uses: { svr: boolean; baseRate: boolean };
  /** Whether a part tracks the base rate. */
  tracker: boolean;
  onChange: (next: Partial<Plan>) => void;
}) {
  const titleId = useId();
  const base = plan.baseRate ?? DEFAULT_BASE_RATE;
  const changes = plan.baseRateChanges ?? [];
  const setChange = (id: string, next: Partial<BaseRateChange>) =>
    onChange({ baseRateChanges: changes.map((c) => (c.id === id ? { ...c, ...next } : c)) });
  const addChange = () => {
    const last = changes.at(-1);
    const from = last ? addMonths(last.fromMonth, last.fromYear, 12) : addMonths(plan.startMonth, plan.startYear, 12);
    const rate = Math.max(0, quoted((last?.rate ?? base) - 0.0025));
    onChange({ baseRateChanges: [...changes, { id: newId(), fromMonth: from.month, fromYear: from.year, rate }] });
  };
  const start = plan.startYear * 12 + plan.startMonth;

  return (
    <section className="lender-rates" aria-labelledby={titleId} data-tour="lender-rates">
      <h3 id={titleId} className="group-title">
        {uses.svr ? "Standard variable and base rates" : "Base rate"}
      </h3>
      <p className="hint">
        {uses.svr && "Your lender's standard variable rate (SVR) is paid once a deal ends. "}
        {tracker ? "Trackers follow the Bank of England base rate" : "The SVR moves with the Bank of England base rate"}: add any changes you expect.
      </p>
      <div className="field-row">
        {uses.svr && (
          <NumberField label="Lender's SVR" suffix="%" scale={100} max={100} value={plan.svr ?? DEFAULT_SVR} onChange={(v) => onChange({ svr: v })} className="field-narrow" />
        )}
        <NumberField label="Base rate" suffix="%" scale={100} max={100} value={base} onChange={(v) => onChange({ baseRate: v })} className="field-narrow" />
      </div>
      {changes.length > 0 && (
        <ul className="rules rate-changes">
          {changes.map((c, i) => {
            const at = c.fromYear * 12 + c.fromMonth;
            const repeated = changes.findIndex((x) => x.fromYear === c.fromYear && x.fromMonth === c.fromMonth) < i;
            return (
              <li key={c.id} className="rule">
                <MonthYearField label="From" month={c.fromMonth} year={c.fromYear} onChange={(month, year) => setChange(c.id, { fromMonth: month, fromYear: year })} />
                <NumberField label="Base rate" suffix="%" scale={100} max={100} value={c.rate} onChange={(v) => setChange(c.id, { rate: v })} className="field-narrow" />
                {(at <= start || repeated) && (
                  <p className="rule-warning" role="status">
                    {repeated
                      ? "Another change already starts this month, so this one never applies."
                      : "This is from the first payment or before, so it replaces the base rate above."}
                  </p>
                )}
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove the base rate change from ${monthYear({ year: c.fromYear, month: c.fromMonth })}`}
                  onClick={() => onChange({ baseRateChanges: changes.filter((x) => x.id !== c.id) })}
                >
                  Remove
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <p className="part-actions">
        <button type="button" className="link-button" onClick={addChange}>
          Add a base rate change
        </button>
      </p>
      {uses.svr && changes.length > 0 && <p className="hint">The SVR moves by as much as the base rate does, as lenders usually pass changes on.</p>}
    </section>
  );
}

/** When a part is paid off in the plan: the payment that clears it, counted from the first (0). */
export interface PaidOff {
  t: number;
  year: number;
  month: number;
}

/** When the part at `index` (among the parts with an amount) is paid off in the plan, or null if it isn't. */
export function paidOffAt(result: SimulationResult, index: number | null): PaidOff | null {
  if (index === null) return null;
  const t = paidOffIndex(result, index);
  const row = result.months[t];
  return row ? { t, year: row.year, month: row.month } : null;
}
