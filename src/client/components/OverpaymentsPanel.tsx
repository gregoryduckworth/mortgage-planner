import { useId, useMemo, useRef, useState } from "react";
import { allowanceBreaches, type AllowanceBreach } from "../../shared/allowance.js";
import { chargeAdvice, type ChargeAdvice } from "../../shared/avoidCharge.js";
import { paymentCount, switchType, type SwitchRun } from "../../shared/overpayments.js";
import type { Plan } from "../../shared/plan.js";
import { overpaymentSchedule, type PaymentSchedule } from "../../shared/schedule.js";
import type { Overpayment, Scenario } from "../../shared/schema.js";
import { partClearings, type SimulationResult } from "../../shared/simulate.js";
import { duration, money, monthYear, newId } from "../format.js";
import { addMonths, MONTHS, MonthSelect, MonthYearField } from "./MonthYearField.js";
import { NumberField } from "./NumberField.js";

/** Whether a year goes over the overpayment allowance, so the Overpayments tab can be marked. */
export function useAllowance(scenario: Scenario, result: SimulationResult) {
  return useMemo(() => {
    const hasCharge = scenario.parts.some((p) => p.amount > 0 && p.earlyRepaymentCharge);
    if (!hasCharge) return { hasCharge, breaches: [], movedPayments: false, advice: null };
    const breaches = allowanceBreaches(scenario, result);
    const lastYear = Math.max(...breaches.map((b) => b.year));
    // Whether a paid-off part's payment has moved to the others by then, adding to what's overpaid.
    const movedPayments = partClearings(scenario, result).some((c) => c.year <= lastYear);
    return { hasCharge, breaches, movedPayments, advice: chargeAdvice(scenario, breaches) };
  }, [scenario, result]);
}

/**
 * The Overpayments tab: each overpayment, then any years over the allowance with the ways to avoid
 * the charge, or where to pay each part to stay within it.
 */
export function OverpaymentsPanel({
  plan,
  scenario,
  result,
  allowance,
  onChange,
}: {
  plan: Plan;
  scenario: Scenario;
  result: SimulationResult;
  allowance: ReturnType<typeof useAllowance>;
  onChange: (next: Partial<Plan>) => void;
}) {
  const { hasCharge, breaches, movedPayments, advice } = allowance;
  const counted = scenario.parts.filter((p) => p.amount > 0);
  // Where to send each overpayment, for a plan that keeps parts within their allowance.
  const schedule = useMemo(
    () => (scenario.allocation === "within-allowance" ? overpaymentSchedule(scenario, result) : null),
    [scenario, result],
  );
  const setOverpayment = (id: string, next: Partial<Overpayment>) =>
    onChange({ overpayments: plan.overpayments.map((o) => (o.id === id ? { ...o, ...next } : o)) });
  const addOverpayment = () =>
    onChange({
      overpayments: [
        ...plan.overpayments,
        { id: newId(), frequency: "yearly", amount: 5_000, fromMonth: 12, fromYear: plan.startYear, toMonth: 12, toYear: plan.startYear + 4 },
      ],
    });

  return (
    <div data-tour="overpayments">
      {plan.overpayments.length === 0 && <p className="hint">No overpayments. Add one to see how much sooner you'd be mortgage-free.</p>}
      <ul className="overpayments">
        {plan.overpayments.map((o) => (
          <OverpaymentRow
            key={o.id}
            overpayment={o}
            onChange={(next) => setOverpayment(o.id, next)}
            onRemove={() => onChange({ overpayments: plan.overpayments.filter((x) => x.id !== o.id) })}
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
          onMove={() => onChange({ allocation: "within-allowance" })}
        />
      )}
      {breaches.length === 0 && hasCharge && plan.allocation === "within-allowance" && plan.overpayments.length > 0 && (
        <div className="hint within-note">
          <p>
            Each part with an early repayment charge is kept within its yearly allowance; anything over goes to the next highest rate.
            Ask your lender to put each overpayment where it's shown below. You can change this in Settings.
          </p>
          {schedule && <PaymentSteps schedule={schedule} name={(i) => counted[i]?.name || `Part ${i + 1}`} />}
        </div>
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

const listNames = (names: string[]): string =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;

const SHOWN_STEPS = 6;

/** "Jan to May 2026", or "Jul 2026 to May 2027" across a year end. */
function monthRange(from: { year: number; month: number }, to: { year: number; month: number }): string {
  if (from.year !== to.year) return `${monthYear(from, "short")} to ${monthYear(to, "short")}`;
  return `${new Date(from.year, from.month - 1, 1).toLocaleDateString("en-GB", { month: "short" })} to ${monthYear(to, "short")}`;
}

/**
 * Where to send each overpayment while a charge applies, as steps to give the lender: when, how much,
 * and to which part, then where it goes once every charge has ended. Long lists show the first few.
 */
function PaymentSteps({ schedule, name }: { schedule: PaymentSchedule; name: (i: number) => string }) {
  const [all, setAll] = useState(false);
  const steps = schedule.runs.map((run) => {
    const each = run.months > 1 ? " a month" : "";
    const sends = run.parts.map((i) => {
      const amount = run.amounts[i] ?? 0;
      return `${money(amount, !Number.isInteger(amount))}${each} to ${name(i)}`;
    });
    return { key: `${run.from.year}-${run.from.month}`, when: run.months > 1 ? monthRange(run.from, run.to) : monthYear(run.from, "short"), what: listNames(sends) };
  });
  const shown = all ? steps : steps.slice(0, SHOWN_STEPS);
  return (
    <div className="pay-steps">
      <p className="pay-steps-title">When to pay each part</p>
      <ul>
        {shown.map((step) => (
          <li key={step.key}>
            <strong>{step.when}:</strong> {step.what}.
          </li>
        ))}
      </ul>
      {steps.length > SHOWN_STEPS && (
        <button type="button" className="link-button" onClick={() => setAll((v) => !v)}>
          {all ? "Show fewer" : `Show all ${steps.length}`}
        </button>
      )}
      {schedule.after && (
        <p>
          From {monthYear(schedule.after.from, "short")} there's no charge, so the overpayment can all go to {listNames(schedule.after.parts.map(name))}.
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
          : "Your lender may charge on the extra. Set the charge's rates in Settings to see roughly how much."}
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
                    {advice.move.schedule && <PaymentSteps schedule={advice.move.schedule} name={name} />}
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
                  and compared with the plan as it is. Move it switches your plan to that setting (Settings). Ask your lender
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
