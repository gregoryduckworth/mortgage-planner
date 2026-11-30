import { useEffect, useId, useRef } from "react";
import { DEFAULT_REMORTGAGE_RATE, partTerms, typicalCharge, type PartTerms, type Plan, type PlanPart } from "../../shared/plan.js";
import { dealRate, marginFor, monthAt, rateAt } from "../../shared/rates.js";
import { termLength, type Part, type Scenario } from "../../shared/schema.js";
import { monthlyPayment, type SimulationResult } from "../../shared/simulate.js";
import { duration, money, monthsBetween, monthYear, percent } from "../format.js";
import { Segmented } from "./ChoiceList.js";
import { addMonths, MonthYearField } from "./MonthYearField.js";
import { NumberField } from "./NumberField.js";
import { paidOffAt, quoted, RateNow, type PaidOff } from "./Rates.js";

type RateType = NonNullable<PlanPart["rateType"]>;

const RATE_TYPES: { value: RateType; label: string }[] = [
  { value: "fixed", label: "Fixed" },
  { value: "tracker", label: "Tracker" },
  { value: "variable", label: "Variable" },
];

const DEAL_NAME: Record<RateType, string> = { fixed: "fixed rate", tracker: "tracker", variable: "discount" };

const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** "5%, 4% and 3%". */
const listRates = (rates: number[]): string => {
  const names = rates.map(percent);
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
};

/** The part's rate in a few words: "4.2% fixed", "the base rate + 0.75%", "the SVR − 1%". */
function rateText(part: PlanPart): string {
  const margin = part.margin ?? 0;
  switch (part.rateType ?? "fixed") {
    case "tracker":
      return margin > 0 ? `the base rate + ${percent(margin)}` : "the base rate";
    case "variable":
      return margin > 0 ? `the SVR − ${percent(margin)}` : "the SVR";
    default:
      return `${percent(part.annualRate)} fixed`;
  }
}

/** Whether the part is paid off before its term ends, so it's worth saying. */
const paidOffEarly = (resolved: Part, paidOff: PaidOff | null): paidOff is PaidOff =>
  !!paidOff && paidOff.t + 1 < (resolved.startsAfter ?? 0) + termLength(resolved);

/** The interest charged on the part at `index` (among the parts with an amount) over the whole plan. */
const partInterest = (result: SimulationResult, index: number | null): number =>
  index === null ? 0 : result.months.reduce((sum, m) => sum + (m.partInterest[index] ?? 0), 0);

/** A closed part in a sentence or two: what's owed, the rate and when its deal ends, and the term left. */
function partSummary(plan: Plan, part: PlanPart, terms: PartTerms, paidOff: PaidOff | null, resolved: Part): string {
  const then = plan.afterDeal === "remortgage" ? "then a new rate" : "then the SVR";
  const until = terms.dealEnd ? ` to ${monthYear(terms.dealEnd, "short")}, ${then}` : "";
  const sentences = terms.startsAfter
    ? [`${money(part.amount)} from ${monthYear(part.started, "short")} at ${rateText(part)}${until}.`, `Over ${duration(terms.left)}.`]
    : [`${money(part.amount)} at ${rateText(part)}${until}.`, `${duration(Math.max(terms.left, 0))} left.`];
  if (paidOffEarly(resolved, paidOff)) sentences.push(`Paid off in ${monthYear(paidOff, "short")} in this plan.`);
  return sentences.join(" ");
}

/**
 * What happens when the deal ends, from the scenario's own schedule: how long the deal lasts and
 * when it ends, then the rate from the month after and what the payment goes to.
 */
function dealSentence(plan: Plan, part: PlanPart, terms: PartTerms, index: number | null, result: SimulationResult): string {
  const name = DEAL_NAME[part.rateType ?? "fixed"];
  const end = terms.dealEnd;
  if (!end || terms.dealLength === null) return part.rateType === "fixed" || !part.rateType ? "The rate is fixed for the whole term." : `The ${name} lasts the whole term.`;
  const remortgage = plan.afterDeal === "remortgage";
  const newRate = percent(plan.remortgageRate ?? DEFAULT_REMORTGAGE_RATE);
  const after = addMonths(end.month, end.year, 1);
  const t = monthsBetween({ year: plan.startYear, month: plan.startMonth }, after);
  if (t <= 0) {
    return `Its ${name} ended in ${monthYear(end)}, so it pays ${remortgage ? `the new rate, ${newRate},` : "the SVR"} from the first payment here.`;
  }
  const lasted = `${capital(name)} for ${duration(terms.dealLength)}, until ${monthYear(end)}.`;
  const row = result.months[t];
  const payment = index === null ? 0 : (row?.partPayments[index] ?? 0);
  if (index === null || payment <= 0) return `${lasted} It's paid off by then.`;
  const previous = result.months[t - 1]?.partPayments[index] ?? 0;
  const rate = percent(row?.partRates[index] ?? 0);
  const what = remortgage ? `it moves to a new rate, ${rate}` : `it reverts to the SVR, ${rate}`;
  const same = Math.abs(payment - previous) < 0.005;
  return `${lasted} From ${monthYear(after)} ${what}, and ${
    same ? `the payment stays at ${money(payment, true)}` : `the payment goes from ${money(previous, true)} to ${money(payment, true)}`
  } a month.`;
}

/** The early repayment charge in a sentence, or null if there's none or it ended before the first payment here. */
function chargeSentence(plan: Plan, terms: PartTerms): string | null {
  if (!terms.chargeRates || !terms.dealEnd) return null;
  if (monthsBetween({ year: plan.startYear, month: plan.startMonth }, terms.dealEnd) < 0) return null;
  const which = terms.chargeKind === "typical" ? "A typical early repayment charge" : "An early repayment charge";
  return `${which} until ${monthYear(terms.dealEnd)}: ${listRates(terms.chargeRates)}, a year at a time from the start.`;
}

/** A length as years and months, such as a term or a deal, with a note and a way back to the usual length. */
function LengthField({
  label,
  months,
  allowZero = false,
  note,
  reset,
  onChange,
}: {
  label: string;
  months: number;
  /** Whether 0 years and 0 months is allowed, as for a deal that lasts the whole term. */
  allowZero?: boolean;
  note?: string;
  reset: { label: string; onClick: () => void } | null;
  onChange: (months: number) => void;
}) {
  const id = useId();
  const years = Math.floor(months / 12);
  const rest = months % 12;
  return (
    <div className="field term-field" role="group" aria-labelledby={id}>
      <span id={id} className="field-label">
        {label}
      </span>
      <div className="term-boxes">
        <NumberField label={`${label}, years`} hideLabel suffix="years" integer min={allowZero || rest ? 0 : 1} max={50} value={years} onChange={(v) => onChange(v * 12 + rest)} />
        <NumberField label={`${label}, months`} hideLabel suffix="months" integer min={allowZero || years ? 0 : 1} max={11} value={rest} onChange={(v) => onChange(years * 12 + v)} />
      </div>
      {(note || reset) && (
        <p className="length-note">
          {note}
          {note && reset && " "}
          {reset && (
            <button type="button" className="link-button" onClick={reset.onClick}>
              {reset.label}
            </button>
          )}
        </p>
      )}
    </div>
  );
}

const CHARGE_KINDS: { value: PartTerms["chargeKind"]; label: string }[] = [
  { value: "typical", label: "Typical" },
  { value: "rates", label: "Rate each year" },
  { value: "none", label: "None" },
];

/**
 * The part's early repayment charge: typical, a rate for each year of the deal from the start (as
 * mortgage offers list them), or none. Editing a typical year's rate keeps the others.
 */
function ChargeField({ plan, part, terms, onChange }: { plan: Plan; part: PlanPart; terms: PartTerms; onChange: (p: Partial<PlanPart>) => void }) {
  const years = terms.dealLength === null ? 0 : Math.ceil(terms.dealLength / 12);
  const rates = terms.chargeRates ?? typicalCharge(years);
  const switchTo = (kind: PartTerms["chargeKind"]) => onChange({ charge: kind === "rates" ? rates : kind });
  const startIndex = part.started.year * 12 + part.started.month - 1;
  const endIndex = terms.dealEnd ? terms.dealEnd.year * 12 + terms.dealEnd.month - 1 : startIndex;
  const at = (i: number) => ({ year: Math.floor(i / 12), month: (i % 12) + 1 });

  return (
    <div className="charge-rates">
      <Segmented name={`charge-${part.id}`} label="Early repayment charge" value={terms.chargeKind} options={CHARGE_KINDS} onChange={switchTo} />
      {terms.chargeKind !== "none" && (
        <ol className="charge-list">
          {rates.map((rate, i) => {
            const from = monthYear(at(startIndex + i * 12), "short");
            const to = monthYear(at(Math.min(startIndex + i * 12 + 11, endIndex)), "short");
            const dates = `${from} to ${to}`;
            return (
              <li key={i} className="charge-year">
                <span className="charge-year-name">Year {i + 1}</span>
                <span className="charge-year-dates">{dates}</span>
                <NumberField
                  label={`Charge, year ${i + 1}, ${dates}`}
                  hideLabel
                  suffix="%"
                  scale={100}
                  max={100}
                  value={rate}
                  onChange={(v) => onChange({ charge: rates.map((r, j) => (j === i ? v : r)) })}
                  className="charge-year-rate"
                />
              </li>
            );
          })}
        </ol>
      )}
      <p className="hint charge-hint">
        {terms.chargeKind === "typical"
          ? "Most lenders charge 1% in the final year and 1% more for each year before it, up to 5%. Your mortgage offer gives the real rates; change any here. "
          : terms.chargeKind === "rates"
            ? "The charge on overpaying beyond the yearly allowance, as your mortgage offer lists it. "
            : "Overpay as much as you like while the deal lasts. "}
        {part.charge !== undefined && (
          <button type="button" className="link-button" onClick={() => onChange({ charge: undefined })}>
            Use the usual: {plan.charge === "typical" ? "typical" : "none"}
          </button>
        )}
      </p>
    </div>
  );
}

interface PartRowProps {
  part: PlanPart;
  plan: Plan;
  /** The scenario the calculations work on, and this part as they take it. */
  scenario: Scenario;
  resolved: Part;
  result: SimulationResult;
  /** This part's place among the parts with an amount, as the schedule counts them; null if it has none. */
  index: number | null;
  /** The part the setup tour points at. */
  inTour?: boolean;
  canRemove: boolean;
  open: boolean;
  /** Whether the part was just opened or closed, so focus moves to its close button or its summary. */
  focus: boolean;
  onOpen: () => void;
  onClose: () => void;
  onChange: (p: Partial<PlanPart>) => void;
  onRemove: () => void;
}

/**
 * A mortgage part: when its payments started, what's owed now and its rate. Its term, deal and charge
 * follow the scenario's settings, and can be changed for this part alone.
 */
export function PartRow({ part, plan, scenario, resolved, result, index, inTour = false, canRemove, open, focus, onOpen, onClose, onChange, onRemove }: PartRowProps) {
  const bodyId = useId();
  const itemRef = useRef<HTMLLIElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const summaryRef = useRef<HTMLButtonElement>(null);
  // Opening a part closes the one above it, which can move this one up and out of view.
  useEffect(() => {
    if (!focus) return;
    itemRef.current?.scrollIntoView({ block: "nearest" });
    // Focus stays on the open/close control, which sits in the same place either way.
    (open ? closeRef.current : summaryRef.current)?.focus({ preventScroll: true });
  }, [open, focus]);

  const terms = partTerms(plan, part);
  const type = part.rateType ?? "fixed";
  // A part that starts later shows the payment it starts with.
  const payment = monthlyPayment(resolved.amount, rateAt(scenario, resolved, resolved.startsAfter ?? 0), termLength(resolved));
  const name = part.name || "Unnamed part";
  const paidOff = paidOffAt(result, index);

  if (!open) {
    return (
      <li className="part part-closed" ref={itemRef}>
        <button ref={summaryRef} type="button" className="part-summary" aria-expanded={false} onClick={onOpen}>
          <span className="part-summary-top">
            <span className="part-summary-name">{name}</span>
            <span className="part-payment">{money(payment, true)} a month</span>
            <span className="part-chevron" aria-hidden="true" />
          </span>
          <span className="part-summary-text">{partSummary(plan, part, terms, paidOff, resolved)}</span>
        </button>
      </li>
    );
  }

  const switchType = (to: RateType) => {
    if (to === type) return;
    if (to === "fixed") {
      const { year, month } = monthAt(scenario, 0);
      onChange({ rateType: undefined, margin: undefined, annualRate: quoted(dealRate(scenario, resolved, year, month)) });
    } else {
      onChange({ rateType: to, margin: marginFor(scenario, resolved, to) });
    }
  };
  const firstPayment = monthYear({ year: plan.startYear, month: plan.startMonth });
  const changed = part.termMonths !== undefined || part.dealMonths !== undefined || part.charge !== undefined || type !== "fixed";
  const charge = chargeSentence(plan, terms);

  return (
    <li className="part" ref={itemRef} data-tour={inTour ? "part" : undefined}>
      <div className="part-head">
        <input className="part-name" aria-label="Part name" placeholder="Name this part" value={part.name} onChange={(e) => onChange({ name: e.target.value })} />
        <span className="part-payment">{money(payment, true)} a month</span>
        <button ref={closeRef} type="button" className="part-close" aria-expanded={true} aria-controls={bodyId} aria-label={`Close ${name}`} onClick={onClose}>
          <span className="part-chevron" aria-hidden="true" />
        </button>
      </div>
      <div className="part-body" id={bodyId}>
        <div className="part-fields">
          <MonthYearField label={terms.startsAfter ? "Payments start" : "Payments started"} month={part.started.month} year={part.started.year} onChange={(month, year) => onChange({ started: { month, year } })} />
          <NumberField label={terms.startsAfter ? "Borrowing" : "Owed now"} prefix="£" value={part.amount} onChange={(v) => onChange({ amount: v })} />
          {type === "fixed" ? (
            <NumberField label="Rate" suffix="%" scale={100} max={100} value={part.annualRate} onChange={(v) => onChange({ annualRate: v })} />
          ) : (
            <NumberField label={type === "tracker" ? "Base rate +" : "SVR −"} suffix="%" scale={100} max={100} value={part.margin ?? 0} onChange={(v) => onChange({ margin: v })} />
          )}
        </div>
        <RateNow scenario={scenario} part={resolved} />

        {terms.problem ? (
          <p className="rule-warning part-problem" role="status">
            {`Its ${duration(terms.original)} term ended in ${monthYear(addMonths(part.started.month, part.started.year, terms.original - 1))}, before the first payment here, in ${firstPayment}. Check the start, or its term below.`}
          </p>
        ) : (
          <div className="part-outlook" data-tour={inTour ? "part-outlook" : undefined}>
            <p>
              {terms.startsAfter
                ? `Borrowed in ${monthYear(part.started)}, ${duration(terms.startsAfter)} after the first payment here, and repaid over ${duration(terms.original)}.`
                : `${duration(terms.original)} from ${monthYear(part.started)}, so ${duration(terms.left)} left at the first payment here, in ${firstPayment}.`}
              {paidOff && ` Paid off in ${monthYear(paidOff)} in this plan`}
              {paidOff && index !== null && `, with ${money(partInterest(result, index))} in interest`}
              {paidOff && "."}
            </p>
            <p>{dealSentence(plan, part, terms, index, result)}</p>
            {charge && <p>{charge}</p>}
          </div>
        )}

        <details className="part-more" open={changed || undefined} data-tour={inTour ? "part-more" : undefined}>
          <summary>Change the term, deal or charge for this part{changed ? " (changed)" : ""}</summary>
          <div className="part-more-body">
            <LengthField
              label="Term"
              months={terms.original}
              reset={part.termMonths !== undefined ? { label: `Use the usual ${plan.termYears} years`, onClick: () => onChange({ termMonths: undefined }) } : null}
              onChange={(m) => onChange({ termMonths: m })}
            />
            <Segmented name={`rate-type-${part.id}`} label="Rate type" value={type} options={RATE_TYPES} onChange={switchType} />
            <LengthField
              label={`${capital(DEAL_NAME[type])} for`}
              months={part.dealMonths ?? plan.dealYears * 12}
              allowZero
              note="0 years and 0 months if it lasts the whole term."
              reset={
                part.dealMonths !== undefined
                  ? { label: `Use the usual ${plan.dealYears ? `${plan.dealYears} years` : "whole term"}`, onClick: () => onChange({ dealMonths: undefined }) }
                  : null
              }
              onChange={(m) => onChange({ dealMonths: m })}
            />
            {terms.dealLength !== null && <ChargeField plan={plan} part={part} terms={terms} onChange={onChange} />}
          </div>
        </details>

        {canRemove && (
          <div className="part-actions part-footer">
            <button type="button" className="link-button link-quiet part-remove" aria-label={`Remove ${name}`} onClick={onRemove}>
              Remove part
            </button>
          </div>
        )}
      </div>
    </li>
  );
}
