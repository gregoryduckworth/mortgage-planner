import { useId } from "react";
import { baseRateAt, dealRate, DEFAULT_BASE_RATE, DEFAULT_SVR, marginFor, monthAt, svrAt } from "../../shared/rates.js";
import { termLength, type BaseRateChange, type Part, type Scenario } from "../../shared/schema.js";
import type { SimulationResult } from "../../shared/simulate.js";
import { duration, money, monthsBetween, monthYear, newId, percent } from "../format.js";
import { addMonths, MonthYearField } from "./MonthYearField.js";
import { NumberField } from "./NumberField.js";

type RateType = NonNullable<Part["rateType"]>;

const RATE_TYPES: { value: RateType; label: string }[] = [
  { value: "fixed", label: "Fixed" },
  { value: "tracker", label: "Tracker" },
  { value: "variable", label: "Variable" },
];

/** A rate rounded to a hundredth of a percent, as rates are quoted. */
const quoted = (rate: number): number => Math.round(rate * 1e4) / 1e4;

/**
 * The heading of a part's Rate section, with how the rate is set beside it: fixed, tracking the base
 * rate, or variable (a discount off the SVR). Switching keeps the rate at the first payment the same,
 * so only the way it moves changes.
 */
export function RateHead({ scenario, part, titleId, onChange }: { scenario: Scenario; part: Part; titleId: string; onChange: (p: Partial<Part>) => void }) {
  const type = part.rateType ?? "fixed";
  const switchTo = (to: RateType) => {
    if (to === type) return;
    if (to === "fixed") {
      const { year, month } = monthAt(scenario, 0);
      onChange({ rateType: "fixed", annualRate: quoted(dealRate(scenario, part, year, month)) });
    } else {
      onChange({ rateType: to, margin: marginFor(scenario, part, to) });
    }
  };
  return (
    <div className="part-section-head">
      <h4 id={titleId} className="part-section-title">
        Rate
      </h4>
      <fieldset className="segmented segmented-small rate-type">
        <legend className="visually-hidden">Rate type</legend>
        {RATE_TYPES.map((t) => (
          <label key={t.value} className="segment">
            <input type="radio" name={`rate-type-${part.id}`} value={t.value} checked={type === t.value} onChange={() => switchTo(t.value)} />
            <span>{t.label}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}

/** The part's rate: the fixed rate, a tracker's margin over the base rate, or a variable deal's discount off the SVR. */
export function RateField({ part, onChange }: { part: Part; onChange: (p: Partial<Part>) => void }) {
  const type = part.rateType ?? "fixed";
  if (type === "fixed") {
    return <NumberField label="Fixed rate" suffix="%" scale={100} max={100} value={part.annualRate} onChange={(v) => onChange({ annualRate: v })} className="field-narrow" />;
  }
  return (
    <NumberField
      label={type === "tracker" ? "Base rate +" : "SVR −"}
      suffix="%"
      scale={100}
      max={100}
      value={part.margin ?? 0}
      onChange={(v) => onChange({ margin: v })}
      className="field-narrow"
    />
  );
}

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
        ? `${percent(baseRateAt(scenario, year, month))} base rate + ${margin} = ${percent(rate)} to start with. It follows the base rate below.`
        : `${percent(svrAt(scenario, year, month))} SVR − ${margin} = ${percent(rate)} to start with. It moves when the SVR does.`}
    </p>
  );
}

const DEAL_NAMES: Record<RateType, { end: string; until: string; for: string }> = {
  fixed: { end: "At the end of the fixed rate", until: "Fixed until", for: "Fixed for" },
  tracker: { end: "At the end of the tracker", until: "Tracker until", for: "Tracker for" },
  variable: { end: "At the end of the discount", until: "Discount until", for: "Discount for" },
};

/**
 * What happens when the part's deal ends: it reverts to the SVR from the month after a date, or the
 * deal lasts the whole term. Reverting shows the date, starting from when deals usually end.
 */
export function DealEndChoice({
  part,
  usualEnd,
  onChange,
}: {
  part: Part;
  /** When a deal usually ends, used when the part is first set to revert to the SVR. */
  usualEnd: () => { month: number; year: number };
  onChange: (p: Partial<Part>) => void;
}) {
  const labelId = useId();
  const names = DEAL_NAMES[part.rateType ?? "fixed"];
  const end = part.dealEnd;
  return (
    <>
      <div className="deal-after">
        <span id={labelId} className="field-label">
          {names.end}
        </span>
        <fieldset className="segmented segmented-small" aria-labelledby={labelId}>
          <label className="segment">
            <input type="radio" name={`deal-end-${part.id}`} checked={!!end} onChange={() => onChange({ dealEnd: usualEnd() })} />
            <span>Reverts to the SVR</span>
          </label>
          <label className="segment">
            <input type="radio" name={`deal-end-${part.id}`} checked={!end} onChange={() => onChange({ dealEnd: undefined })} />
            <span>Lasts the whole term</span>
          </label>
        </fieldset>
      </div>
      {end && (
        <div className="deal-until">
          {part.started && monthsBetween(part.started, end) >= 0 ? (
            <DealLength started={part.started} end={end} label={names.for} onChange={(dealEnd) => onChange({ dealEnd })} />
          ) : (
            <MonthYearField label={names.until} month={end.month} year={end.year} onChange={(month, year) => onChange({ dealEnd: { month, year } })} />
          )}
        </div>
      )}
    </>
  );
}

/** A deal entered as how long it lasts from when the part's payments started, such as "Fixed for 5 years", with the month it ends. */
function DealLength({
  started,
  end,
  label,
  onChange,
}: {
  started: { month: number; year: number };
  end: { month: number; year: number };
  label: string;
  onChange: (end: { month: number; year: number }) => void;
}) {
  const id = useId();
  const length = monthsBetween(started, end) + 1;
  const years = Math.floor(length / 12);
  const months = length % 12;
  const setLength = (next: number) => onChange(addMonths(started.month, started.year, next - 1));
  return (
    <div className="field term-field deal-length" role="group" aria-labelledby={id}>
      <span id={id} className="field-label">
        {label}
      </span>
      <div className="term-boxes">
        <NumberField label={`${label} years`} hideLabel suffix="years" integer min={months ? 0 : 1} max={50} value={years} onChange={(v) => setLength(v * 12 + months)} />
        <NumberField label={`${label} months`} hideLabel suffix="months" integer min={years ? 0 : 1} max={11} value={months} onChange={(v) => setLength(years * 12 + v)} />
      </div>
      <p className="term-left">
        From {monthYear(started)}, so until {monthYear(end)}.
      </p>
    </div>
  );
}

/** What the part pays once its deal ends: its rate and payment from the month after, from the scenario's own schedule. */
export function DealOutlook({
  scenario,
  part,
  index,
  result,
}: {
  scenario: Scenario;
  part: Part;
  /** Index into the scenario's parts that have an amount, as the schedule counts them; null if this part has none. */
  index: number | null;
  result: SimulationResult;
}) {
  const end = part.dealEnd;
  if (!end) return null;
  const after = addMonths(end.month, end.year, 1);
  const t = monthsBetween({ year: scenario.startYear, month: scenario.startMonth }, after);
  const row = result.months[t];
  const before = result.months[t - 1];
  const payment = index === null ? 0 : (row?.partPayments[index] ?? 0);
  const previous = index === null ? 0 : (before?.partPayments[index] ?? 0);
  const rate = index === null ? 0 : (row?.partRates[index] ?? 0);

  let outlook: string;
  if (t <= 0) outlook = "This is before the first payment, so the part pays the SVR from the start.";
  else if (index === null || payment <= 0) outlook = "This part is paid off by then, so the deal's end makes no difference.";
  else {
    // A rate change from before then replaces the SVR, so the SVR is only named when it's what's paid.
    const svr = Math.abs(rate - svrAt(scenario, after.year, after.month)) < 1e-9;
    const what = svr ? `it reverts to the SVR, ${percent(rate)}` : `its rate is ${percent(rate)}`;
    const same = Math.abs(payment - previous) < 0.005;
    outlook = `From ${monthYear(after)} ${what}, and ${same ? `the payment stays at ${money(payment, true)}` : `the payment goes from ${money(previous, true)} to ${money(payment, true)}`} a month.`;
  }

  return (
    <p className="hint deal-outlook">{outlook}</p>
  );
}

/**
 * The lender's SVR and the Bank of England base rate, with how the base rate may change. Shown when a
 * part pays the SVR after its deal, has a variable deal, or tracks the base rate.
 */
export function LenderRates({
  scenario,
  uses,
  onChange,
}: {
  scenario: Scenario;
  uses: { svr: boolean; baseRate: boolean };
  onChange: (next: Partial<Scenario>) => void;
}) {
  const titleId = useId();
  const base = scenario.baseRate ?? DEFAULT_BASE_RATE;
  const changes = scenario.baseRateChanges ?? [];
  const tracker = scenario.parts.some((p) => p.amount > 0 && p.rateType === "tracker");
  const setChange = (id: string, next: Partial<BaseRateChange>) =>
    onChange({ baseRateChanges: changes.map((c) => (c.id === id ? { ...c, ...next } : c)) });
  const addChange = () => {
    const last = changes.at(-1);
    const from = last ? addMonths(last.fromMonth, last.fromYear, 12) : addMonths(scenario.startMonth, scenario.startYear, 12);
    const rate = Math.max(0, quoted((last?.rate ?? base) - 0.0025));
    onChange({ baseRateChanges: [...changes, { id: newId(), fromMonth: from.month, fromYear: from.year, rate }] });
  };
  const start = scenario.startYear * 12 + scenario.startMonth;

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
          <NumberField label="Lender's SVR" suffix="%" scale={100} max={100} value={scenario.svr ?? DEFAULT_SVR} onChange={(v) => onChange({ svr: v })} className="field-narrow" />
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
  const t = result.months.findIndex((m) => (m.partBalances[index] ?? 0) <= 0);
  const row = result.months[t];
  return row ? { t, year: row.year, month: row.month } : null;
}

/** Whether a part is paid off before its term ends, so it's worth marking. */
export const paidOffEarly = (part: Part, paidOff: PaidOff | null): paidOff is PaidOff => !!paidOff && paidOff.t + 1 < termLength(part);

/**
 * A part in a sentence or two, as a closed part shows it: what's owed, the rate and its deal, and the
 * term, e.g. "£120,000 at 4.2% fixed until Dec 2030, then the SVR. 20 years left."
 */
export function partSummary(part: Part, paidOff: PaidOff | null = null): string {
  const type = part.rateType ?? "fixed";
  const margin = part.margin ?? 0;
  const rate =
    type === "tracker"
      ? margin > 0
        ? `on a tracker at the base rate + ${percent(margin)}`
        : "tracking the base rate"
      : type === "variable"
        ? margin > 0
          ? `at the SVR − ${percent(margin)}`
          : "on the SVR"
        : `at ${percent(part.annualRate)} fixed`;
  const until = part.dealEnd ? ` until ${monthYear(part.dealEnd, "short")}, then the SVR` : "";
  const sentences = [`${money(part.amount)} ${rate}${until}.`, `${duration(termLength(part))} left.`];
  if (paidOffEarly(part, paidOff)) sentences.push(`Paid off in ${monthYear(paidOff, "short")} in this plan.`);
  const changes = part.rateChanges.length;
  if (changes > 0) sentences.push(changes === 1 ? "One rate change." : `${changes} rate changes.`);
  const erc = part.earlyRepaymentCharge;
  if (erc) sentences.push(`Early repayment charge until ${monthYear({ year: erc.untilYear, month: erc.untilMonth }, "short")}.`);
  return sentences.join(" ");
}
