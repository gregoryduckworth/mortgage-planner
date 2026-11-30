import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { allowanceBreaches, chargeYears, type AllowanceBreach } from "../../shared/allowance.js";
import { chargeAdvice, type ChargeAdvice } from "../../shared/avoidCharge.js";
import {
  DEFAULT_ALLOWANCE,
  termLength,
  type EarlyRepaymentCharge,
  type Overpayment,
  type OverpaymentAllowance,
  type Part,
  type RateChange,
  type Scenario,
} from "../../shared/schema.js";
import { monthlyPayment, partClearings, simulate } from "../../shared/simulate.js";
import { paymentCount, switchType, type SwitchRun } from "../../shared/overpayments.js";
import { duration, money, monthYear, monthsBetween, newId } from "../format.js";
import { NumberField } from "./NumberField.js";

/** The editor's sections, one tab each. */
export type EditorTab = "mortgage" | "overpayments" | "settings";

interface Props {
  scenario: Scenario;
  tab: EditorTab;
  onTabChange: (tab: EditorTab) => void;
  onChange: (scenario: Scenario) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString("en-GB", { month: "long" }));

/** The calendar month `count` months after `month`/`year`. */
function addMonths(month: number, year: number, count: number): { month: number; year: number } {
  const index = year * 12 + month - 1 + count;
  return { month: (index % 12) + 1, year: Math.floor(index / 12) };
}

const EDITOR_TABS: { id: EditorTab; label: string }[] = [
  { id: "mortgage", label: "Mortgage" },
  { id: "overpayments", label: "Overpayments" },
  { id: "settings", label: "Payment settings" },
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

interface Choice<T extends string> {
  value: T;
  label: string;
  description: string;
}

const ALLOCATION_OPTIONS: Choice<Scenario["allocation"]>[] = [
  {
    value: "highest-rate-first",
    label: "The highest-rate part first",
    description: "Everything goes to the part with the highest interest rate until it's paid off, then the next highest. This saves the most interest.",
  },
  {
    value: "by-balance",
    label: "Every part, by what it owes",
    description: "Split across the parts in proportion to their balances, so a part owing twice as much gets twice as much.",
  },
  {
    value: "by-payment",
    label: "Every part, by its monthly payment",
    description: "Split in proportion to each part's monthly payment. Some lenders do this when you don't say which part an overpayment is for.",
  },
  {
    value: "within-allowance",
    label: "The highest-rate part first, within the allowance",
    description:
      "As above, but a part with an early repayment charge takes no more than its yearly allowance; the rest goes to the next highest rate, so no charge is due.",
  },
];

const CLEARING_OPTIONS: Choice<Scenario["whenPartClears"]>[] = [
  {
    value: "redirect",
    label: "Move its payment to the other parts",
    description: "You keep paying the same monthly total. The paid-off part's payment goes to the parts still owing, so they're paid off sooner.",
  },
  {
    value: "stop",
    label: "Stop its payment, so the total drops",
    description: "Your monthly payment goes down by that part's payment. The other parts carry on with their own payments to the end of their terms.",
  },
];

function allowanceBasisOptions(share: number): Choice<OverpaymentAllowance["basis"]>[] {
  const percent = `${Math.round(share * 1000) / 10}%`;
  return [
    {
      value: "per-part",
      label: "Each part",
      description: `Each part has its own allowance of ${percent} of what it owes. Paying more than that into one part costs a charge, even if the total is less.`,
    },
    {
      value: "whole",
      label: "The whole mortgage",
      description: `One allowance of ${percent} of the total owed, which you can pay into any part.`,
    },
  ];
}

/** A set of options shown all at once, each with a line on what it does, so choosing one moves nothing. */
function ChoiceList<T extends string>({
  name,
  label,
  value,
  options,
  onChange,
}: {
  name: string;
  label: string;
  value: T;
  options: Choice<T>[];
  onChange: (value: T) => void;
}) {
  const labelId = useId();
  return (
    <div className="field">
      <span id={labelId} className="field-label">
        {label}
      </span>
      <div className="choice-list" role="radiogroup" aria-labelledby={labelId}>
        {options.map((o) => (
          <label key={o.value} className="choice">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span className="choice-text">
              <span className="choice-label">{o.label}</span>
              <span className="choice-description">{o.description}</span>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function ScenarioEditor({ scenario, tab, onTabChange, onChange, onDuplicate, onDelete }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof Scenario>(key: K, value: Scenario[K]) => onChange({ ...scenario, [key]: value });
  const hasCharge = scenario.parts.some((p) => p.amount > 0 && p.earlyRepaymentCharge);
  const allowance = scenario.overpaymentAllowance ?? DEFAULT_ALLOWANCE;
  const setAllowance = (next: Partial<OverpaymentAllowance>) => set("overpaymentAllowance", { ...allowance, ...next });
  const { breaches, movedPayments, advice } = useMemo(() => {
    if (!hasCharge) return { breaches: [], movedPayments: false, advice: null };
    const result = simulate(scenario);
    const breaches = allowanceBreaches(scenario, result);
    const lastYear = Math.max(...breaches.map((b) => b.year));
    // Whether a paid-off part's payment has moved to the others by then, adding to what's overpaid.
    const movedPayments = scenario.whenPartClears === "redirect" && partClearings(scenario, result).some((c) => c.year <= lastYear);
    return { breaches, movedPayments, advice: chargeAdvice(scenario, breaches) };
  }, [hasCharge, scenario]);

  const setPart = (id: string, next: Partial<Part>) =>
    set("parts", scenario.parts.map((p) => (p.id === id ? { ...p, ...next } : p)));
  const addPart = () =>
    set("parts", [
      ...scenario.parts,
      { id: newId(), name: `Part ${scenario.parts.length + 1}`, amount: 50_000, annualRate: 0.045, termYears: 25, rateChanges: [] },
    ]);

  const setOverpayment = (id: string, next: Partial<Overpayment>) =>
    set("overpayments", scenario.overpayments.map((o) => (o.id === id ? { ...o, ...next } : o)));
  const addOverpayment = () =>
    set("overpayments", [
      ...scenario.overpayments,
      {
        id: newId(),
        frequency: "yearly",
        amount: 5_000,
        fromMonth: 12,
        fromYear: scenario.startYear,
        toMonth: 12,
        toYear: scenario.startYear + 4,
      },
    ]);

  return (
    <section className="editor" aria-labelledby="editor-title">
      <div className="editor-head">
        <h2 id="editor-title" className="section-title">Edit scenario</h2>
        <button type="button" className="button button-quiet" onClick={onDuplicate} data-tour="duplicate">
          Duplicate
        </button>
      </div>

      <EditorTabs tab={tab} onTabChange={onTabChange} alert={breaches.length > 0} />
      <div role="tabpanel" id="editor-panel-mortgage" aria-labelledby="editor-tab-mortgage" hidden={tab !== "mortgage"} className="editor-panel">
        <div className="field-row" data-tour="basics">
          <label className="field field-wide">
            <span className="field-label">Name</span>
            <input className="field-input" value={scenario.name} onChange={(e) => set("name", e.target.value)} />
          </label>
          <MonthYearField
            label="First payment"
            month={scenario.startMonth}
            year={scenario.startYear}
            onChange={(month, year) => onChange({ ...scenario, startMonth: month, startYear: year })}
          />
        </div>

        <h3 className="group-title">Mortgage parts</h3>
        {scenario.parts.length === 0 && <p className="hint">Add a part to give this scenario something to repay.</p>}
        <ol className="parts">
          {scenario.parts.map((part, i) => (
            <PartRow
              key={part.id}
              part={part}
              inTour={i === 0}
              startMonth={scenario.startMonth}
              startYear={scenario.startYear}
              canRemove={scenario.parts.length > 1}
              onChange={(next) => setPart(part.id, next)}
              onRemove={() => set("parts", scenario.parts.filter((p) => p.id !== part.id))}
            />
          ))}
        </ol>
        <button type="button" className="button" onClick={addPart}>
          Add part
        </button>
      </div>
      <div role="tabpanel" id="editor-panel-overpayments" aria-labelledby="editor-tab-overpayments" hidden={tab !== "overpayments"} className="editor-panel">
        <div data-tour="overpayments">
          {scenario.overpayments.length === 0 && <p className="hint">No overpayments. Add one to see how much sooner you'd be mortgage-free.</p>}
          <ul className="overpayments">
            {scenario.overpayments.map((o) => (
              <OverpaymentRow
                key={o.id}
                overpayment={o}
                onChange={(next) => setOverpayment(o.id, next)}
                onRemove={() => set("overpayments", scenario.overpayments.filter((x) => x.id !== o.id))}
              />
            ))}
          </ul>
          <button type="button" className="button" onClick={addOverpayment}>
            Add overpayment
          </button>
          {breaches.length > 0 && (
            <ChargeSummary
              breaches={breaches}
              advice={advice}
              scenario={scenario}
              movedPayments={movedPayments}
              onMove={() => set("allocation", "within-allowance")}
            />
          )}
          {breaches.length === 0 && hasCharge && scenario.allocation === "within-allowance" && scenario.overpayments.length > 0 && (
            <p className="hint within-note">
              Each part with an early repayment charge is kept within its yearly allowance; anything over goes to the next highest
              rate. You can change this in Payment settings.
            </p>
          )}
        </div>
      </div>
      <div role="tabpanel" id="editor-panel-settings" aria-labelledby="editor-tab-settings" hidden={tab !== "settings"} className="editor-panel">
        <div data-tour="payment-choices">
          <div className="choices">
            <ChoiceList
              name={`allocation-${scenario.id}`}
              label="Overpayments pay off"
              value={scenario.allocation}
              options={ALLOCATION_OPTIONS.filter((o) => o.value !== "within-allowance" || hasCharge || scenario.allocation === o.value)}
              onChange={(v) => set("allocation", v)}
            />
            <div className="field">
              <ChoiceList
                name={`clears-${scenario.id}`}
                label="When a part is paid off"
                value={scenario.whenPartClears}
                options={CLEARING_OPTIONS}
                onChange={(v) => set("whenPartClears", v)}
              />
              <ClearingInfo scenario={scenario} />
            </div>
            {hasCharge && (
              <div className="field" role="group" aria-labelledby={`allowance-${scenario.id}`}>
                <span id={`allowance-${scenario.id}`} className="field-label">
                  Yearly overpayment allowance
                </span>
                <p className="hint allowance-hint">
                  While a part has an early repayment charge, usually until its fixed or tracker deal ends, you can overpay up to this
                  share of what you owe on 1 January each year without a charge. Overpay more and the charge is taken on the extra.
                  Your mortgage offer gives the figure.
                </p>
                <div className="allowance-row">
                  <NumberField
                    label="Allowance"
                    hideLabel
                    suffix="%"
                    scale={100}
                    max={100}
                    value={allowance.share}
                    onChange={(v) => setAllowance({ share: v })}
                    className="field-narrow"
                  />
                  <span className="allowance-text">of what's owed on 1 January</span>
                </div>
                <ChoiceList
                  name={`allowance-basis-${scenario.id}`}
                  label="Counted for"
                  value={allowance.basis}
                  options={allowanceBasisOptions(allowance.share)}
                  onChange={(v) => setAllowance({ basis: v })}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="danger-zone">
        {confirmDelete ? (
          <p>
            Delete “{scenario.name}”? This can’t be undone.{" "}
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

interface PartRowProps {
  part: Part;
  /** The part the setup tour points at. */
  inTour?: boolean;
  startMonth: number;
  startYear: number;
  canRemove: boolean;
  onChange: (p: Partial<Part>) => void;
  onRemove: () => void;
}

function PartRow({ part, inTour = false, startMonth, startYear, canRemove, onChange, onRemove }: PartRowProps) {
  const termMonths = termLength(part);
  const termId = useId();
  const erc = part.earlyRepaymentCharge;
  /** Charges usually last until the deal ends: the month before the first rate change, or five years in. */
  const addCharge = () => {
    const firstChange = Math.min(...part.rateChanges.map((c) => c.afterMonths).filter((m) => m < termMonths), 60);
    const until = addMonths(startMonth, startYear, firstChange - 1);
    onChange({ earlyRepaymentCharge: { untilMonth: until.month, untilYear: until.year } });
  };
  const payment = monthlyPayment(part.amount, part.annualRate, termMonths);
  const setChange = (id: string, next: Partial<RateChange>) =>
    onChange({ rateChanges: part.rateChanges.map((c) => (c.id === id ? { ...c, ...next } : c)) });

  return (
    <li className="part" data-tour={inTour ? "part" : undefined}>
      <div className="part-head">
        <input
          className="part-name"
          aria-label="Part name"
          placeholder="Name this part"
          value={part.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        <span className="part-payment">{money(payment, true)} a month</span>
        {canRemove && (
          <button type="button" className="link-button link-quiet" aria-label={`Remove ${part.name || "this part"}`} onClick={onRemove}>
            Remove
          </button>
        )}
      </div>
      <div className="part-body">
        <div className="part-fields">
          <NumberField label="Amount" prefix="£" value={part.amount} onChange={(v) => onChange({ amount: v })} />
          <NumberField label="Rate" suffix="%" scale={100} max={100} value={part.annualRate} onChange={(v) => onChange({ annualRate: v })} className="field-narrow" />
          {/* Either box can be 0, but not both: a term is at least a month. */}
          <div className="field term-field" role="group" aria-labelledby={termId}>
            <span id={termId} className="field-label">
              Term
            </span>
            <div className="term-boxes">
              <NumberField label="Years" hideLabel suffix="years" integer min={part.termMonths ? 0 : 1} max={50} value={part.termYears} onChange={(v) => onChange({ termYears: v })} />
              <NumberField label="Months" hideLabel suffix="months" integer min={part.termYears ? 0 : 1} max={11} value={part.termMonths ?? 0} onChange={(v) => onChange({ termMonths: v })} />
            </div>
          </div>
        </div>

        {part.rateChanges.length > 0 && (
          <ul className="rules rate-changes">
            {part.rateChanges.map((c) => (
              <li key={c.id} className="rule">
                <NumberField label="After" suffix="months" integer min={1} max={termMonths - 1} value={c.afterMonths} onChange={(v) => setChange(c.id, { afterMonths: v })} className="field-narrow" />
                <NumberField label="New rate" suffix="%" scale={100} max={100} value={c.annualRate} onChange={(v) => setChange(c.id, { annualRate: v })} className="field-narrow" />
                {c.afterMonths >= termMonths ? (
                  <p className="rule-warning" role="status">
                    The term ends after {duration(termMonths)}, so this never applies.
                  </p>
                ) : (
                  part.rateChanges.findIndex((x) => x.afterMonths === c.afterMonths) < part.rateChanges.indexOf(c) && (
                    <p className="rule-warning" role="status">
                      Another rate change is already after {c.afterMonths} months, so this one never applies.
                    </p>
                  )
                )}
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Remove the rate change after ${c.afterMonths} months`}
                  onClick={() => onChange({ rateChanges: part.rateChanges.filter((x) => x.id !== c.id) })}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {erc && (
          <div className="rules rate-changes">
            <div className="rule">
              <MonthYearField
                label="Early repayment charge until"
                month={erc.untilMonth}
                year={erc.untilYear}
                onChange={(month, year) => onChange({ earlyRepaymentCharge: { ...erc, untilMonth: month, untilYear: year } })}
              />
              <button type="button" className="icon-button" aria-label="Remove the early repayment charge" onClick={() => onChange({ earlyRepaymentCharge: undefined })}>
                Remove
              </button>
            </div>
            <ChargeRates erc={erc} name={`erc-${part.id}`} onChange={(next) => onChange({ earlyRepaymentCharge: next })} />
          </div>
        )}
        <div className="part-actions" data-tour={inTour ? "part-extras" : undefined}>
          <button
            type="button"
            className="link-button"
            onClick={() =>
              onChange({
                rateChanges: [...part.rateChanges, { id: newId(), afterMonths: Math.min(60, termMonths - 1), annualRate: part.annualRate }],
              })
            }
          >
            Add a rate change
          </button>
          {!erc && (
            <button type="button" className="link-button" onClick={addCharge}>
              Add an early repayment charge
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

type ChargeMode = "none" | "same" | "yearly";

const CHARGE_MODES: { value: ChargeMode; label: string }[] = [
  { value: "none", label: "Not set" },
  { value: "same", label: "One rate" },
  { value: "yearly", label: "Rate each year" },
];

/** A typical five-year deal's charges, falling a point a year: 5%, 4%, 3%, 2%, 1%. */
const TYPICAL_YEARLY_RATES = [0.05, 0.04, 0.03, 0.02, 0.01];

/**
 * The charge on overpaying beyond the allowance: not set (only the allowance is checked), one rate
 * throughout, or a rate for each year of the deal, each shown with the month its year ends.
 */
function ChargeRates({ erc, name, onChange }: { erc: EarlyRepaymentCharge; name: string; onChange: (erc: EarlyRepaymentCharge) => void }) {
  const rates = erc.rates;
  const mode: ChargeMode = !rates?.length ? "none" : rates.length === 1 ? "same" : "yearly";
  const setRates = (next: number[] | undefined) => onChange({ ...erc, rates: next });
  const switchTo = (next: ChargeMode) => {
    if (next === "none") setRates(undefined);
    else if (next === "same") setRates([rates?.[0] ?? 0.05]);
    else setRates(rates && rates.length > 1 ? rates : TYPICAL_YEARLY_RATES);
  };
  const years = chargeYears(erc);

  return (
    <div className="charge-rates">
      <span className="field-label">Charge on overpaying beyond the allowance</span>
      <fieldset className="segmented segmented-small">
        <legend className="visually-hidden">Charge on overpaying beyond the allowance</legend>
        {CHARGE_MODES.map((m) => (
          <label key={m.value} className="segment">
            <input type="radio" name={name} value={m.value} checked={mode === m.value} onChange={() => switchTo(m.value)} />
            <span>{m.label}</span>
          </label>
        ))}
      </fieldset>
      {mode === "same" && (
        <NumberField label="Charge" suffix="%" scale={100} max={100} value={rates?.[0] ?? 0} onChange={(v) => setRates([v])} className="field-narrow" />
      )}
      {mode === "yearly" && rates && (
        <>
          <ol className="charge-list">
            {years.map((y, i) => {
              const ends = monthYear({ year: y.untilYear, month: y.untilMonth }, "short");
              const starts = i === 0 ? null : monthYear(addMonths(y.untilMonth, y.untilYear, -11), "short");
              return (
                <li key={i} className="charge-year">
                  <span className="charge-year-name">Year {i + 1}</span>
                  <span className="charge-year-dates">{starts ? `${starts} to ${ends}` : `To ${ends}`}</span>
                  <NumberField
                    label={`Year ${i + 1} charge, ${starts ? `${starts} to ${ends}` : `to ${ends}`}`}
                    hideLabel
                    suffix="%"
                    scale={100}
                    max={100}
                    value={y.rate}
                    onChange={(v) => setRates(rates.map((r, j) => (j === i ? v : r)))}
                    className="charge-year-rate"
                  />
                </li>
              );
            })}
          </ol>
          <p className="charge-actions">
            {rates.length < 10 && (
              <button type="button" className="link-button" onClick={() => setRates([...rates, Math.max(0, Math.round(((rates.at(-1) ?? 0.01) - 0.01) * 1000) / 1000)])}>
                Add a year
              </button>
            )}
            {rates.length > 2 && (
              <button type="button" className="link-button link-quiet" onClick={() => setRates(rates.slice(0, -1))}>
                Remove year {rates.length}
              </button>
            )}
          </p>
          <p className="hint charge-hint">Enter a rate for every year of the deal, first year first. The last year ends when the charge does.</p>
        </>
      )}
    </div>
  );
}

const FREQUENCIES: { value: Overpayment["frequency"]; label: string }[] = [
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
  { value: "one-off", label: "One-off" },
];

const AMOUNT_LABEL: Record<Overpayment["frequency"], string> = {
  monthly: "Amount a month",
  yearly: "Amount a year",
  "one-off": "Amount",
};

function OverpaymentRow({ overpayment: o, onChange, onRemove }: { overpayment: Overpayment; onChange: (o: Partial<Overpayment>) => void; onRemove: () => void }) {
  const count = paymentCount(o);
  // Remembers the overpayment from before a run of type switches, so switching back restores it.
  const switches = useRef<SwitchRun | null>(null);
  const switchTo = (to: Overpayment["frequency"]) => {
    const { next, run } = switchType(o, to, switches.current);
    switches.current = run;
    onChange(next);
  };
  const amount = money(o.amount, !Number.isInteger(o.amount));
  const monthName = MONTHS[o.fromMonth - 1];

  return (
    <li className="overpayment">
      <div className="overpayment-head">
        <fieldset className="segmented">
          <legend className="visually-hidden">Type of overpayment</legend>
          {FREQUENCIES.map((f) => (
            <label key={f.value} className="segment">
              <input type="radio" name={`frequency-${o.id}`} value={f.value} checked={o.frequency === f.value} onChange={() => switchTo(f.value)} />
              <span>{f.label}</span>
            </label>
          ))}
        </fieldset>
        <button type="button" className="icon-button" aria-label={`Remove the ${money(o.amount)} ${o.frequency} overpayment`} onClick={onRemove}>
          Remove
        </button>
      </div>

      <div className="overpayment-body">
        <div className={`overpayment-fields overpayment-${o.frequency}`}>
          <NumberField label={AMOUNT_LABEL[o.frequency]} prefix="£" value={o.amount} onChange={(v) => onChange({ amount: v })} />
          {o.frequency === "monthly" && (
            <>
              <MonthYearField label="From" month={o.fromMonth} year={o.fromYear} onChange={(month, year) => onChange({ fromMonth: month, fromYear: year })} />
              <MonthYearField label="To" month={o.toMonth} year={o.toYear} onChange={(month, year) => onChange({ toMonth: month, toYear: year })} />
            </>
          )}
          {o.frequency === "yearly" && (
            <>
              <label className="field">
                <span className="field-label">Paid in</span>
                <MonthSelect value={o.fromMonth} onChange={(month) => onChange({ fromMonth: month })} />
              </label>
              <NumberField label="From" value={o.fromYear} integer min={1900} max={2200} onChange={(v) => onChange({ fromYear: v })} />
              <NumberField label="To" value={o.toYear} integer min={1900} max={2200} onChange={(v) => onChange({ toYear: v })} />
            </>
          )}
          {o.frequency === "one-off" && (
            <MonthYearField label="Paid in" month={o.fromMonth} year={o.fromYear} onChange={(month, year) => onChange({ fromMonth: month, fromYear: year })} />
          )}
        </div>

        <p className="overpayment-summary">
          {count === 0
            ? "This ends before it starts, so nothing is overpaid."
            : o.frequency === "one-off"
              ? `${amount} in ${monthName} ${o.fromYear}.`
              : o.frequency === "yearly"
                ? `${amount} every ${monthName}, ${count} ${count === 1 ? "payment" : "payments"}, ${money(o.amount * count)} in all.`
                : `${amount} a month, ${count} ${count === 1 ? "payment" : "payments"}, ${money(o.amount * count)} in all.`}
        </p>
      </div>
    </li>
  );
}

function MonthSelect({ value, onChange, label }: { value: number; onChange: (month: number) => void; label?: string }) {
  return (
    <select className="field-input" aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {MONTHS.map((name, i) => (
        <option key={name} value={i + 1}>
          {name}
        </option>
      ))}
    </select>
  );
}

/** A month and a year under one label, e.g. "From: March 2027". */
function MonthYearField({ label, month, year, onChange }: { label: string; month: number; year: number; onChange: (month: number, year: number) => void }) {
  const id = useId();
  return (
    <div className="field field-month-year" role="group" aria-labelledby={id}>
      <span id={id} className="field-label">
        {label}
      </span>
      <span className="month-year">
        <MonthSelect label={`${label} month`} value={month} onChange={(m) => onChange(m, year)} />
        <NumberField label={`${label} year`} hideLabel value={year} integer min={1900} max={2200} onChange={(y) => onChange(month, y)} className="field-year" />
      </span>
    </div>
  );
}

const listNames = (names: string[]): string =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

/**
 * Explains the "when a part is paid off" setting with this scenario's own figures: what happens as
 * each part is paid off, and what choosing the other option would change.
 */
function ClearingInfo({ scenario }: { scenario: Scenario }) {
  const parts = scenario.parts.filter((p) => p.amount > 0);
  const redirect = scenario.whenPartClears === "redirect";
  const { result, other, clearings } = useMemo(() => {
    const result = simulate(scenario);
    const other = simulate({ ...scenario, whenPartClears: redirect ? "stop" : "redirect" });
    return { result, other, clearings: partClearings(scenario, result) };
  }, [scenario, redirect]);
  const name = (i: number) => parts[i]?.name || `Part ${i + 1}`;

  const months = result.payoff && other.payoff ? monthsBetween(result.payoff, other.payoff) : null;
  const interest = Math.round(other.totalInterest - result.totalInterest);

  return (
    <div className="info-panel">
      <p className="info-heading">In this scenario</p>
      {parts.length < 2 ? (
        <p>This scenario has one part, so this setting makes no difference.</p>
      ) : clearings.length === 0 ? (
        <p>No part is paid off while others still owe, so this setting makes no difference here.</p>
      ) : (
        <ul>
            {clearings.map((c) => (
              <li key={c.part}>
                <strong>{monthYear(c, "short")}:</strong> {name(c.part)} is paid off.{" "}
                {redirect
                  ? scenario.allocation === "highest-rate-first" || scenario.allocation === "within-allowance"
                    ? `Its payment moves to ${name(c.remaining[0] ?? 0)}${c.remaining.length > 1 ? ", the highest rate left" : ""}.`
                    : `Its payment is shared between ${listNames(c.remaining.map(name))}.`
                  : `Your monthly payment drops from ${money(c.paymentBefore, true)} to ${money(c.paymentAfter, true)}.`}
              </li>
            ))}
        </ul>
      )}

      {parts.length > 1 && result.payoff && other.payoff && months !== null && months !== 0 && (
        <p>
          {redirect
            ? `If each payment stopped instead, you'd be mortgage-free in ${monthYear(other.payoff)}, ${duration(months)} later, and pay ${money(interest)} more interest.`
            : `If you kept paying the same total instead, you'd be mortgage-free in ${monthYear(other.payoff)}, ${duration(-months)} sooner, and pay ${money(-interest)} less interest.`}
        </p>
      )}
    </div>
  );
}

const SHOWN_YEARS = 6;

/**
 * Years over the overpayment allowance, as a small table with each year's estimated charge, then the
 * ways to avoid the charge ranked by what they cost, with how each is worked out tucked away below.
 */
function ChargeSummary({
  breaches,
  advice,
  scenario,
  movedPayments,
  onMove,
}: {
  breaches: AllowanceBreach[];
  advice: ChargeAdvice | null;
  scenario: Scenario;
  movedPayments: boolean;
  /** Switches the plan to keeping each part within its allowance. */
  onMove: () => void;
}) {
  const titleId = useId();
  const parts = scenario.parts.filter((p) => p.amount > 0);
  const name = (i: number) => parts[i]?.name || `Part ${i + 1}`;
  const involved = [...new Set(breaches.map((b) => b.part))];
  /** The one part that goes over, if only one does, so it's named once rather than on every row. */
  const onePart = involved.length === 1 ? (involved[0] ?? null) : null;
  const years = new Set(breaches.map((b) => b.year)).size;
  const known = breaches.every((b) => b.charge !== null);
  const total = breaches.reduce((sum, b) => sum + (b.charge ?? 0), 0);
  const shown = breaches.slice(0, SHOWN_YEARS);

  const options = advice
    ? [
        ...(advice.move
          ? [
              {
                id: "move",
                label: `Move the extra to ${listNames(advice.move.receivers.map(name)) || "the other parts"}`,
                cost: `${
                  Math.abs(advice.move.interestChange) < 0.5
                    ? "No change in interest"
                    : `About ${money(Math.abs(advice.move.interestChange))} ${advice.move.interestChange > 0 ? "more" : "less"} interest`
                }, ${advice.move.charges > 0 ? `about ${money(advice.move.charges)} in charges` : "no charges"}`,
                value: advice.move.interestChange + advice.move.charges,
              },
            ]
          : []),
        {
          id: "wait",
          label: `Wait until ${monthYear(addMonths(advice.chargeEnds.month, advice.chargeEnds.year, 1), "short")}`,
          cost: `About ${money(advice.waitCost)} more interest`,
          value: advice.waitCost,
        },
        { id: "pay", label: "Overpay and pay the charge", cost: `About ${money(advice.charge)} in charges`, value: advice.charge },
      ].sort((a, b) => a.value - b.value || (a.id === advice.best ? -1 : b.id === advice.best ? 1 : 0))
    : [];

  return (
    <section className="charge-box" aria-labelledby={titleId}>
      <h3 id={titleId} className="charge-box-title">
        Over the overpayment allowance{onePart !== null ? ` on ${name(onePart)}` : ""} in {years} {years === 1 ? "year" : "years"}
      </h3>
      <p className="charge-box-lead">
        {known
          ? `About ${money(total)} in early repayment charges in all.`
          : "Your lender may charge on the extra. Set the charge's rates on the Mortgage tab to see roughly how much."}
      </p>

      <table className="charge-table">
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">Overpaid</th>
            <th scope="col">Allowance</th>
            <th scope="col">Over</th>
            {known && <th scope="col">Charge</th>}
          </tr>
        </thead>
        <tbody>
          {shown.map((b) => (
            <tr key={`${b.year}-${b.part}`}>
              <th scope="row">
                {b.year}
                {onePart === null && b.part !== null && <span className="charge-table-part">{name(b.part)}</span>}
              </th>
              <td>{money(b.overpaid)}</td>
              <td>{money(b.allowance)}</td>
              <td className="charge-table-over">{money(b.over)}</td>
              {known && <td>{money(b.charge ?? 0)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {breaches.length > SHOWN_YEARS && <p className="charge-box-note">And {breaches.length - SHOWN_YEARS} more in later years.</p>}
      {movedPayments && <p className="charge-box-note">Overpaid includes payments moved from parts already paid off, which lenders count too.</p>}

      {advice && (
        <>
          <h4 className="charge-box-subtitle">Ways to avoid it, cheapest first</h4>
          <ol className="avoid-options">
            {options.map((o, i) => (
              <li key={o.id} className={i === 0 ? "avoid-option is-best" : "avoid-option"}>
                <span className="avoid-label">
                  {o.label}
                  {i === 0 && <span className="avoid-badge">Cheapest</span>}
                </span>
                <span className="avoid-cost">{o.cost}</span>
                {o.id === "move" && advice.move && (
                  <div className="avoid-move">
                    <p>
                      {onePart !== null ? `${name(onePart)} stays` : "Each part with a charge stays"} within its allowance every
                      year, and the rest goes to the next highest rate.{" "}
                      {advice.move.payoff &&
                        (advice.move.payoffChange === 0
                          ? `You'd still be mortgage-free in ${monthYear(advice.move.payoff)}.`
                          : `You'd be mortgage-free in ${monthYear(advice.move.payoff)}, ${duration(Math.abs(advice.move.payoffChange))} ${
                              advice.move.payoffChange > 0 ? "later" : "sooner"
                            }.`)}
                    </p>
                    <button type="button" className="button button-small" onClick={onMove}>
                      Move it
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ol>
          <details className="avoid-details">
            <summary>How these are worked out</summary>
            <ul>
              <li>
                <strong>Keep to the allowance:</strong> the Allowance column is the most you can overpay each year without a charge.
              </li>
              {advice.move && (
                <li>
                  <strong>Move the extra:</strong> the plan is run again with overpayments set to keep each part within its allowance,
                  and compared with the plan as it is. Move it switches your plan to that setting (Payment settings). Ask your lender
                  to put each payment into the right part.
                </li>
              )}
              <li>
                <strong>Wait:</strong> save the {money(advice.over)} over the allowance and pay it in once the charge ends. The cost
                is the interest on it in the meantime.
              </li>
              <li>
                <strong>Use the new year:</strong> the allowance resets on 1 January, so a payment split between December and January
                uses two years' allowances.
              </li>
            </ul>
          </details>
        </>
      )}
      <p className="charge-box-note">These are estimates. Check your allowance and charges with your lender before you overpay.</p>
    </section>
  );
}
