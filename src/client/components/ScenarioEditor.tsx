import { useId, useState } from "react";
import type { Overpayment, Part, RateChange, Scenario } from "../../shared/schema.js";
import { monthlyPayment, partClearings, simulate } from "../../shared/simulate.js";
import { duration, money, monthYear, monthsBetween, newId } from "../format.js";
import { NumberField } from "./NumberField.js";

interface Props {
  scenario: Scenario;
  onChange: (scenario: Scenario) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString("en-GB", { month: "long" }));

export function ScenarioEditor({ scenario, onChange, onDuplicate, onDelete }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [showClearingInfo, setShowClearingInfo] = useState(false);
  const set = <K extends keyof Scenario>(key: K, value: Scenario[K]) => onChange({ ...scenario, [key]: value });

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
        <button type="button" className="button button-quiet" onClick={onDuplicate}>
          Duplicate
        </button>
      </div>

      <div className="field-row">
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
        {scenario.parts.map((part) => (
          <PartRow
            key={part.id}
            part={part}
            canRemove={scenario.parts.length > 1}
            onChange={(next) => setPart(part.id, next)}
            onRemove={() => set("parts", scenario.parts.filter((p) => p.id !== part.id))}
          />
        ))}
      </ol>
      <button type="button" className="button" onClick={addPart}>
        Add part
      </button>

      <h3 className="group-title">Overpayments</h3>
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

      <h3 className="group-title">How payments work</h3>
      <div className="choices">
        <label className="field">
          <span className="field-label">Overpayments pay off</span>
          <select className="field-input" value={scenario.allocation} onChange={(e) => set("allocation", e.target.value as Scenario["allocation"])}>
            <option value="highest-rate-first">The highest-rate part first</option>
            <option value="by-balance">Every part, in proportion to its balance</option>
          </select>
        </label>
        <div className="field">
          <span className="field-label-row">
            <label htmlFor={`clears-${scenario.id}`} className="field-label">
              When a part is paid off
            </label>
            <button
              type="button"
              className="info-button"
              aria-expanded={showClearingInfo}
              aria-controls={`clears-info-${scenario.id}`}
              onClick={() => setShowClearingInfo((open) => !open)}
            >
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                <circle cx="8" cy="8" r="6.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
                <path d="M8 7.25v4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                <circle cx="8" cy="4.9" r="0.95" fill="currentColor" />
              </svg>
              {showClearingInfo ? "Hide explanation" : "What does this mean?"}
            </button>
          </span>
          <select
            id={`clears-${scenario.id}`}
            className="field-input"
            value={scenario.whenPartClears}
            onChange={(e) => set("whenPartClears", e.target.value as Scenario["whenPartClears"])}
          >
            <option value="redirect">Move its payment to the other parts</option>
            <option value="stop">Stop its payment, so the total drops</option>
          </select>
          {showClearingInfo && <ClearingInfo id={`clears-info-${scenario.id}`} scenario={scenario} />}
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

function PartRow({ part, canRemove, onChange, onRemove }: { part: Part; canRemove: boolean; onChange: (p: Partial<Part>) => void; onRemove: () => void }) {
  const termMonths = part.termYears * 12;
  const payment = monthlyPayment(part.amount, part.annualRate, termMonths);
  const setChange = (id: string, next: Partial<RateChange>) =>
    onChange({ rateChanges: part.rateChanges.map((c) => (c.id === id ? { ...c, ...next } : c)) });

  return (
    <li className="part">
      <div className="part-fields">
        <label className="field field-wide">
          <span className="field-label">Part</span>
          <input className="field-input" value={part.name} onChange={(e) => onChange({ name: e.target.value })} />
        </label>
        <NumberField label="Amount" prefix="£" value={part.amount} onChange={(v) => onChange({ amount: v })} />
        <NumberField label="Rate" suffix="%" scale={100} max={100} value={part.annualRate} onChange={(v) => onChange({ annualRate: v })} className="field-narrow" />
        <NumberField label="Term" suffix="years" integer min={1} max={50} value={part.termYears} onChange={(v) => onChange({ termYears: v })} className="field-narrow" />
      </div>
      <p className="part-payment">
        {money(payment, true)} a month
        {canRemove && (
          <button type="button" className="link-button link-danger" onClick={onRemove}>
            Remove part
          </button>
        )}
      </p>

      {part.rateChanges.length > 0 && (
        <ul className="rules rate-changes">
          {part.rateChanges.map((c) => (
            <li key={c.id} className="rule">
              <NumberField label="After" suffix="months" integer min={1} max={termMonths - 1} value={c.afterMonths} onChange={(v) => setChange(c.id, { afterMonths: v })} className="field-narrow" />
              <NumberField label="New rate" suffix="%" scale={100} max={100} value={c.annualRate} onChange={(v) => setChange(c.id, { annualRate: v })} className="field-narrow" />
              {c.afterMonths >= termMonths && (
                <p className="rule-warning" role="status">
                  This is after the {part.termYears}-year term ends, so it never applies.
                </p>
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
    </li>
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

/**
 * Switching between monthly and yearly keeps the same total a year (£10,000 a year ↔ £833.33 a month).
 * Going back to yearly snaps a total that's within the pennies lost to rounding to whole pounds.
 */
function convertAmount(amount: number, from: Overpayment["frequency"], to: Overpayment["frequency"]): number {
  if (from === "yearly" && to === "monthly") return Math.round((amount / 12) * 100) / 100;
  if (from === "monthly" && to === "yearly") {
    const yearly = Math.round(amount * 12 * 100) / 100;
    return Math.abs(yearly - Math.round(yearly)) <= 0.06 ? Math.round(yearly) : yearly;
  }
  return amount;
}

/** How many payments an overpayment makes, so its row can say what it adds up to. */
function paymentCount(o: Overpayment): number {
  if (o.frequency === "one-off") return 1;
  if (o.frequency === "yearly") return Math.max(0, o.toYear - o.fromYear + 1);
  return Math.max(0, (o.toYear - o.fromYear) * 12 + (o.toMonth - o.fromMonth) + 1);
}

function OverpaymentRow({ overpayment: o, onChange, onRemove }: { overpayment: Overpayment; onChange: (o: Partial<Overpayment>) => void; onRemove: () => void }) {
  const count = paymentCount(o);
  const amount = money(o.amount, !Number.isInteger(o.amount));
  const monthName = MONTHS[o.fromMonth - 1];

  return (
    <li className="overpayment">
      <div className="overpayment-head">
        <fieldset className="segmented">
          <legend className="visually-hidden">Type of overpayment</legend>
          {FREQUENCIES.map((f) => (
            <label key={f.value} className="segment">
              <input type="radio" name={`frequency-${o.id}`} value={f.value} checked={o.frequency === f.value} onChange={() => onChange({ frequency: f.value, amount: convertAmount(o.amount, o.frequency, f.value) })} />
              <span>{f.label}</span>
            </label>
          ))}
        </fieldset>
        <button type="button" className="icon-button" aria-label={`Remove the ${money(o.amount)} ${o.frequency} overpayment`} onClick={onRemove}>
          Remove
        </button>
      </div>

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
function ClearingInfo({ id, scenario }: { id: string; scenario: Scenario }) {
  const parts = scenario.parts.filter((p) => p.amount > 0);
  const redirect = scenario.whenPartClears === "redirect";
  const result = simulate(scenario);
  const other = simulate({ ...scenario, whenPartClears: redirect ? "stop" : "redirect" });
  const clearings = partClearings(scenario, result);
  const name = (i: number) => parts[i]?.name || `Part ${i + 1}`;

  const months = result.payoff && other.payoff ? monthsBetween(result.payoff, other.payoff) : null;
  const interest = Math.round(other.totalInterest - result.totalInterest);

  return (
    <div id={id} className="info-panel">
      {redirect ? (
        <p>
          When a part is paid off, you keep paying the same monthly total. Its payment carries on and goes to the parts still
          owing ({scenario.allocation === "highest-rate-first" ? "the highest rate first" : "split by balance"}), so they're
          paid off sooner.
        </p>
      ) : (
        <p>
          When a part is paid off, its payment stops and your monthly total goes down. The other parts carry on with their own
          payments until the end of their terms.
        </p>
      )}

      {parts.length < 2 ? (
        <p>This scenario has one part, so this setting makes no difference.</p>
      ) : clearings.length > 0 ? (
        <>
          <p className="info-heading">In this scenario</p>
          <ul>
            {clearings.map((c) => (
              <li key={c.part}>
                <strong>{monthYear(c, "short")}:</strong> {name(c.part)} is paid off.{" "}
                {redirect
                  ? scenario.allocation === "highest-rate-first"
                    ? `Its payment moves to ${name(c.remaining[0] ?? 0)}${c.remaining.length > 1 ? ", the highest rate left" : ""}.`
                    : `Its payment is shared between ${listNames(c.remaining.map(name))}.`
                  : `Your monthly payment drops from ${money(c.paymentBefore, true)} to ${money(c.paymentAfter, true)}.`}
              </li>
            ))}
          </ul>
        </>
      ) : null}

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
