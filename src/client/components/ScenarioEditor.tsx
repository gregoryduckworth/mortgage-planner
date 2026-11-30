import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { allowanceBreaches, chargeYears, typicalRates, type AllowanceBreach } from "../../shared/allowance.js";
import { chargeAdvice, type ChargeAdvice } from "../../shared/avoidCharge.js";
import { overpaymentSchedule, type PaymentSchedule } from "../../shared/schedule.js";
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
import { rateAt, usesRates } from "../../shared/rates.js";
import { originalTerm, startProblem, termLeft, withTermFromStart, withTermsFromStarts, type Started } from "../../shared/term.js";
import { monthlyPayment, partClearings, simulate, type SimulationResult } from "../../shared/simulate.js";
import { paymentCount, switchType, type SwitchRun } from "../../shared/overpayments.js";
import { duration, money, monthYear, monthsBetween, newId } from "../format.js";
import { addMonths, MONTHS, MonthSelect, MonthYearField } from "./MonthYearField.js";
import { NumberField } from "./NumberField.js";
import { DealEndChoice, DealOutlook, LenderRates, paidOffAt, partSummary, RateField, RateHead, RateNow } from "./Rates.js";

/** The editor's sections, one tab each. */
export type EditorTab = "mortgage" | "overpayments" | "settings";

interface Props {
  scenario: Scenario;
  tab: EditorTab;
  onTabChange: (tab: EditorTab) => void;
  onChange: (scenario: Scenario) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  /** While the tour runs a part is kept open, so its steps have something to point at. */
  touring?: boolean;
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

const PAYMENT_FALLS_OPTIONS: Choice<NonNullable<Scenario["whenPaymentFalls"]>>[] = [
  {
    value: "lower",
    label: "Pay the lower amount",
    description: "Your lender works the payment out again from what's left to pay, which is what happens unless you ask. Overpaying early lowers it, so you pay less each month for longer.",
  },
  {
    value: "keep",
    label: "Keep paying the same",
    description: "Ask your lender to keep your payment as it was. The extra comes off what you owe, so you're mortgage-free sooner. While a part has an early repayment charge, the extra counts towards its allowance.",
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

export function ScenarioEditor({ scenario, tab, onTabChange, onChange, onDuplicate, onDelete, touring = false }: Props) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = <K extends keyof Scenario>(key: K, value: Scenario[K]) => onChange({ ...scenario, [key]: value });
  const hasCharge = scenario.parts.some((p) => p.amount > 0 && p.earlyRepaymentCharge);
  const allowance = scenario.overpaymentAllowance ?? DEFAULT_ALLOWANCE;
  const setAllowance = (next: Partial<OverpaymentAllowance>) => set("overpaymentAllowance", { ...allowance, ...next });
  const result = useMemo(() => simulate(scenario), [scenario]);
  const counted = scenario.parts.filter((p) => p.amount > 0);
  // Where to send each overpayment, for a plan that keeps parts within their allowance.
  const schedule = useMemo(
    () => (scenario.allocation === "within-allowance" ? overpaymentSchedule(scenario, result) : null),
    [scenario, result],
  );
  const uses = usesRates(scenario);
  // A payment can only be worked out again if a part's rate can change: a deal that ends, a tracker or
  // variable rate, or a rate change.
  const ratesCanChange = uses.baseRate || scenario.parts.some((p) => p.amount > 0 && p.rateChanges.length > 0);
  const { breaches, movedPayments, advice } = useMemo(() => {
    if (!hasCharge) return { breaches: [], movedPayments: false, advice: null };
    const breaches = allowanceBreaches(scenario, result);
    const lastYear = Math.max(...breaches.map((b) => b.year));
    // Whether a paid-off part's payment has moved to the others by then, adding to what's overpaid.
    const movedPayments = scenario.whenPartClears === "redirect" && partClearings(scenario, result).some((c) => c.year <= lastYear);
    return { breaches, movedPayments, advice: chargeAdvice(scenario, breaches) };
  }, [hasCharge, scenario, result]);

  const setPart = (id: string, next: Partial<Part>) =>
    set("parts", scenario.parts.map((p) => (p.id === id ? { ...p, ...next } : p)));
  // The open part: the one last opened, or the first if that one's gone (removed, or another scenario).
  // The open part: the one last opened, or the first if that one's gone (removed, or another
  // scenario). "none" once it's closed, leaving them all closed. `focus` is the part whose
  // open/close control takes focus after opening or closing it.
  const [opened, setOpened] = useState<{ id: string | null; focus: string | null }>({ id: null, focus: null });
  const firstId = scenario.parts[0]?.id ?? null;
  const openId =
    opened.id === "none" ? (touring ? firstId : null) : scenario.parts.some((p) => p.id === opened.id) ? opened.id : firstId;
  const addPart = () => {
    const id = newId();
    set("parts", [...scenario.parts, { id, name: `Part ${scenario.parts.length + 1}`, amount: 50_000, annualRate: 0.045, termYears: 25, rateChanges: [] }]);
    setOpened({ id, focus: id });
  };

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
            onChange={(month, year) => onChange(withTermsFromStarts({ ...scenario, startMonth: month, startYear: year }))}
          />
        </div>

        <h3 className="group-title">Mortgage parts</h3>
        {scenario.parts.length === 0 && <p className="hint">Add a part to give this scenario something to repay.</p>}
        <ol className="parts">
          {scenario.parts.map((part, i) => (
            <PartRow
              key={part.id}
              part={part}
              inTour={part.id === openId}
              open={part.id === openId}
              focus={opened.focus === part.id}
              onOpen={() => setOpened({ id: part.id, focus: part.id })}
              onClose={() => setOpened({ id: "none", focus: part.id })}
              scenario={scenario}
              result={result}
              index={part.amount > 0 ? scenario.parts.slice(0, i).filter((p) => p.amount > 0).length : null}
              canRemove={scenario.parts.length > 1}
              onChange={(next) => setPart(part.id, next)}
              onRemove={() => set("parts", scenario.parts.filter((p) => p.id !== part.id))}
            />
          ))}
        </ol>
        <button type="button" className="button" onClick={addPart}>
          Add part
        </button>
        {uses.baseRate && <LenderRates scenario={scenario} uses={uses} onChange={(next) => onChange({ ...scenario, ...next })} />}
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
            <div className="hint within-note">
              <p>
                Each part with an early repayment charge is kept within its yearly allowance; anything over goes to the next highest
                rate. Ask your lender to put each overpayment where it's shown below. You can change this in Payment settings.
              </p>
              {schedule && <PaymentSteps schedule={schedule} name={(i) => counted[i]?.name || `Part ${i + 1}`} />}
            </div>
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
            {ratesCanChange && (
              <ChoiceList
                name={`payment-falls-${scenario.id}`}
                label="When a rate change lowers a payment"
                value={scenario.whenPaymentFalls ?? "lower"}
                options={PAYMENT_FALLS_OPTIONS}
                onChange={(v) => set("whenPaymentFalls", v)}
              />
            )}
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

/**
 * A part's term left at the first payment: entered as years and months, or worked out from when its
 * payments started and its original term, for a mortgage taken out a while ago.
 */
function TermField({ part, scenario, onChange }: { part: Part; scenario: Scenario; onChange: (p: Partial<Part>) => void }) {
  const titleId = useId();
  const startedTitleId = useId();
  const { startMonth: month, startYear: year } = scenario;
  const firstPayment = monthYear({ month, year });
  const started = part.started;
  const setStarted = (next: Started) => onChange(withTermFromStart({ ...part, started: next }, month, year));
  // A start saved before its original term was kept: take the term left as the original term.
  useEffect(() => {
    if (part.started && part.started.termYears === undefined) onChange(withTermFromStart(part, month, year));
  });
  if (!started) {
    return (
      // Either box can be 0, but not both: a term is at least a month.
      <div className="field term-field" role="group" aria-labelledby={titleId}>
        <span id={titleId} className="field-label">
          Term left
        </span>
        <div className="term-boxes">
          <NumberField label="Years" hideLabel suffix="years" integer min={part.termMonths ? 0 : 1} max={50} value={part.termYears} onChange={(v) => onChange({ termYears: v })} />
          <NumberField label="Months" hideLabel suffix="months" integer min={part.termYears ? 0 : 1} max={11} value={part.termMonths ?? 0} onChange={(v) => onChange({ termMonths: v })} />
        </div>
        <button
          type="button"
          className="link-button term-switch"
          // Starts as a mortgage taken out at the first payment here, over the term left.
          onClick={() => onChange({ started: { month, year, termYears: part.termYears, termMonths: part.termMonths || undefined } })}
        >
          Work it out from when it started
        </button>
      </div>
    );
  }

  const problem = startProblem(part, started, month, year);
  const left = termLeft(part, started, month, year);
  const original = originalTerm(part, started);
  return (
    <div className="term-started">
      <MonthYearField label="Payments started" month={started.month} year={started.year} onChange={(m, y) => setStarted({ ...started, month: m, year: y })} />
      <div className="field term-field" role="group" aria-labelledby={startedTitleId}>
        <span id={startedTitleId} className="field-label">
          Original term
        </span>
        <div className="term-boxes">
          <NumberField
            label="Original years"
            hideLabel
            suffix="years"
            integer
            min={0}
            max={50}
            value={Math.floor(original / 12)}
            onChange={(v) => setStarted({ ...started, termYears: v, termMonths: original % 12 || undefined })}
          />
          <NumberField
            label="Original months"
            hideLabel
            suffix="months"
            integer
            min={0}
            max={11}
            value={original % 12}
            onChange={(v) => setStarted({ ...started, termYears: Math.floor(original / 12), termMonths: v || undefined })}
          />
        </div>
      </div>
      <div className="field term-left-field">
        <span className="field-label">Term left</span>
        <span className="term-left-value">{duration(problem ? termLength(part) : left)}</span>
      </div>
      <p className={problem ? "term-left rule-warning" : "term-left"} role="status">
        {problem === "after"
          ? `That start is after the first payment here, in ${firstPayment}, so the term left can't be worked out from it. Check the start.`
          : problem === "ended"
            ? `Its last payment was in ${monthYear(addMonths(started.month, started.year, original - 1))}, before the first payment here, in ${firstPayment}. Check the original term, or the start.`
            : `From the first payment here, in ${firstPayment}.`}
      </p>
      <button type="button" className="link-button term-switch" onClick={() => onChange({ started: undefined })}>
        Enter the term left instead
      </button>
    </div>
  );
}

interface PartRowProps {
  part: Part;
  /** The part the setup tour points at. */
  inTour?: boolean;
  scenario: Scenario;
  /** The scenario's schedule, and this part's place in it (null if it has no amount). */
  result: SimulationResult;
  index: number | null;
  canRemove: boolean;
  /** Only one part is open at a time; the others show a summary that opens them. */
  open: boolean;
  /** Whether the part was just opened or closed, so focus moves to its close button or its summary. */
  focus: boolean;
  onOpen: () => void;
  onClose: () => void;
  onChange: (p: Partial<Part>) => void;
  onRemove: () => void;
}

function PartRow({ part, inTour = false, scenario, result, index, canRemove, open, focus, onOpen, onClose, onChange, onRemove }: PartRowProps) {
  const termMonths = termLength(part);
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
  const rateTitleId = useId();
  const chargeTitleId = useId();
  const changesTitleId = useId();
  const erc = part.earlyRepaymentCharge;
  /**
   * When a deal usually ends, for a new deal end or charge: when the other one ends if it's set, or
   * the month before the first rate change, or five years in.
   */
  const usualEnd = (): { month: number; year: number } => {
    if (part.dealEnd) return part.dealEnd;
    if (erc) return { month: erc.untilMonth, year: erc.untilYear };
    // Five years from when payments started, if that's after the first payment here.
    if (part.started) {
      const fiveYears = addMonths(part.started.month, part.started.year, 59);
      if (monthIndexOf(fiveYears.year, fiveYears.month) >= monthIndexOf(scenario.startYear, scenario.startMonth)) return fiveYears;
    }
    const firstChange = Math.min(...part.rateChanges.map((c) => c.afterMonths).filter((m) => m < termMonths), 60);
    return addMonths(scenario.startMonth, scenario.startYear, firstChange - 1);
  };
  /** A new deal end, moving a charge that ends with the deal along with it. */
  const changeDeal = (next: Partial<Part>) => {
    const end = next.dealEnd;
    onChange(end && erc?.withDeal ? { ...next, earlyRepaymentCharge: { ...erc, untilMonth: end.month, untilYear: end.year } } : next);
  };
  const addCharge = () => {
    const until = usualEnd();
    onChange({ earlyRepaymentCharge: { untilMonth: until.month, untilYear: until.year, typical: true, withDeal: part.dealEnd ? true : undefined } });
  };
  const payment = monthlyPayment(part.amount, rateAt(scenario, part, 0), termMonths);
  const setChange = (id: string, next: Partial<RateChange>) =>
    onChange({ rateChanges: part.rateChanges.map((c) => (c.id === id ? { ...c, ...next } : c)) });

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
          <span className="part-summary-text">{partSummary(part, paidOff)}</span>
        </button>
      </li>
    );
  }

  return (
    <li className="part" ref={itemRef} data-tour={inTour ? "part" : undefined}>
      <div className="part-head">
        <input
          className="part-name"
          aria-label="Part name"
          placeholder="Name this part"
          value={part.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        <span className="part-payment">{money(payment, true)} a month</span>
        <button ref={closeRef} type="button" className="part-close" aria-expanded={true} aria-controls={bodyId} aria-label={`Close ${name}`} onClick={onClose}>
          <span className="part-chevron" aria-hidden="true" />
        </button>
      </div>
      <div className="part-body" id={bodyId}>
        <div className="part-fields">
          <NumberField label="Amount" prefix="£" value={part.amount} onChange={(v) => onChange({ amount: v })} />
          <TermField part={part} scenario={scenario} onChange={onChange} />
        </div>

        <section className="part-section" aria-labelledby={rateTitleId} data-tour={inTour ? "part-extras" : undefined}>
          <RateHead scenario={scenario} part={part} titleId={rateTitleId} onChange={onChange} />
          <div className="field-row">
            <RateField part={part} onChange={onChange} />
          </div>
          <RateNow scenario={scenario} part={part} />
          <DealEndChoice part={part} usualEnd={usualEnd} onChange={changeDeal} />
          <DealOutlook scenario={scenario} part={part} index={index} result={result} />
        </section>

        {erc && (
          <section className="part-section" aria-labelledby={chargeTitleId}>
            <div className="part-section-head">
              <h4 id={chargeTitleId} className="part-section-title">
                Early repayment charge
              </h4>
              <button type="button" className="link-button link-quiet" aria-label="Remove the early repayment charge" onClick={() => onChange({ earlyRepaymentCharge: undefined })}>
                Remove
              </button>
            </div>
            <ChargeEnd part={part} erc={erc} onChange={(next) => onChange({ earlyRepaymentCharge: next })} />
            <ChargeRates
              erc={erc}
              name={`erc-${part.id}`}
              start={{ year: scenario.startYear, month: scenario.startMonth }}
              dealStart={part.started}
              onChange={(next) => onChange({ earlyRepaymentCharge: next })}
            />
          </section>
        )}

        {part.rateChanges.length > 0 && (
          <section className="part-section" aria-labelledby={changesTitleId}>
            <div className="part-section-head">
              <h4 id={changesTitleId} className="part-section-title">
                {part.rateChanges.length === 1 ? "Rate change" : "Rate changes"}
              </h4>
            </div>
            <ul className="rules">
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
          </section>
        )}

        <div className="part-actions part-footer">
          <button
            type="button"
            className="link-button"
            onClick={() =>
              onChange({
                rateChanges: [...part.rateChanges, { id: newId(), afterMonths: Math.min(60, termMonths - 1), annualRate: rateAt(scenario, part, 0) }],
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
          {canRemove && (
            <button type="button" className="link-button link-quiet part-remove" aria-label={`Remove ${name}`} onClick={onRemove}>
              Remove part
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

/**
 * When the charge ends: with the part's deal (usually), or on a date of its own. Without a deal end,
 * only the date.
 */
function ChargeEnd({ part, erc, onChange }: { part: Part; erc: EarlyRepaymentCharge; onChange: (erc: EarlyRepaymentCharge) => void }) {
  const labelId = useId();
  const deal = part.dealEnd;
  const withDeal = !!deal && !!erc.withDeal;
  const date = (
    <MonthYearField label="Until" month={erc.untilMonth} year={erc.untilYear} onChange={(month, year) => onChange({ ...erc, untilMonth: month, untilYear: year })} />
  );
  if (!deal) return date;
  const dealName = part.rateType === "tracker" ? "tracker" : part.rateType === "variable" ? "discount" : "fixed rate";
  return (
    <>
      <div className="deal-after charge-end">
        <span id={labelId} className="field-label">
          Ends
        </span>
        <fieldset className="segmented segmented-small" aria-labelledby={labelId}>
          <label className="segment">
            <input type="radio" name={`charge-end-${part.id}`} checked={withDeal} onChange={() => onChange({ ...erc, withDeal: true, untilMonth: deal.month, untilYear: deal.year })} />
            <span>With the {dealName}</span>
          </label>
          <label className="segment">
            <input type="radio" name={`charge-end-${part.id}`} checked={!withDeal} onChange={() => onChange({ ...erc, withDeal: undefined })} />
            <span>On another date</span>
          </label>
        </fieldset>
      </div>
      {withDeal ? <p className="hint charge-until">Until {monthYear(deal)}, when the {dealName} ends.</p> : <div className="deal-until">{date}</div>}
    </>
  );
}

type ChargeMode = "none" | "typical" | "same" | "yearly";

const CHARGE_MODES: { value: ChargeMode; label: string }[] = [
  { value: "none", label: "Not set" },
  { value: "typical", label: "Typical" },
  { value: "same", label: "One rate" },
  { value: "yearly", label: "Rate each year" },
];

/** A year of the charge by what's left of it: "Final year", "2 years left". */
const yearsLeftName = (yearsLeft: number): string => (yearsLeft === 1 ? "Final year" : `${yearsLeft} years left`);

/**
 * A year of the charge's name: "Year 2" counted from when payments started, as mortgage offers list
 * them, or by what's left of it if there's no start or the year is before it.
 */
function yearName(year: { untilMonth: number; untilYear: number }, yearsLeft: number, dealStart: { year: number; month: number } | undefined): string {
  if (!dealStart) return yearsLeftName(yearsLeft);
  const number = Math.floor((monthIndexOf(year.untilYear, year.untilMonth) - monthIndexOf(dealStart.year, dealStart.month)) / 12) + 1;
  return number >= 1 ? `Year ${number}` : yearsLeftName(yearsLeft);
}

/**
 * The charge on overpaying beyond the allowance: not set (only the allowance is checked), the typical
 * rates for the time left, one rate throughout, or a rate for each year. Each year is listed by how
 * much of the charge is left, with its dates, from the first payment on.
 */
function ChargeRates({
  erc,
  name,
  start,
  dealStart,
  onChange,
}: {
  erc: EarlyRepaymentCharge;
  name: string;
  /** The first payment: years of the charge before it aren't listed. */
  start: { year: number; month: number };
  /** When the part's payments started, if entered: the charge's years are counted from then, as Year 1, Year 2. */
  dealStart?: { year: number; month: number } | undefined;
  onChange: (erc: EarlyRepaymentCharge) => void;
}) {
  const rates = erc.rates;
  const mode: ChargeMode = erc.typical ? "typical" : !rates?.length ? "none" : rates.length === 1 ? "same" : "yearly";
  // The typical rates for the whole charge from when payments started, or from the first payment here.
  const from = dealStart ?? start;
  const typical = typicalRates(erc, from.year, from.month);
  const setRates = (next: number[] | undefined) => onChange({ ...erc, typical: undefined, rates: next });
  const switchTo = (next: ChargeMode) => {
    if (next === "typical") onChange({ ...erc, typical: true });
    else if (next === "none") setRates(undefined);
    else if (next === "same") setRates([mode === "typical" ? (typical[0] ?? 0.01) : (rates?.[0] ?? typical[0] ?? 0.05)]);
    else setRates(mode === "yearly" && rates ? rates : typical.length > 1 ? typical : [0.02, 0.01]);
  };

  // The years listed: the typical ones from the first payment, or those entered, leaving out any
  // that ended before the first payment. Editing a typical rate keeps the rest and switches to
  // "Rate each year".
  const shown = mode === "typical" ? typical : (rates ?? []);
  const firstShown = monthIndexOf(start.year, start.month);
  const years = chargeYears({ ...erc, rates: shown })
    .map((y, i) => ({ ...y, i, yearsLeft: shown.length - i, name: yearName(y, shown.length - i, dealStart) }))
    .filter((y) => monthIndexOf(y.untilYear, y.untilMonth) >= firstShown);
  const hidden = shown.length - years.length;
  const setYear = (i: number, rate: number) => setRates(shown.map((r, j) => (j === i ? rate : r)));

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
      {(mode === "typical" || mode === "yearly") && (
        <>
          {years.length > 0 && (
            <ol className="charge-list">
              {years.map((y, k) => {
                const ends = monthYear({ year: y.untilYear, month: y.untilMonth }, "short");
                const yearStart = addMonths(y.untilMonth, y.untilYear, -11);
                // From the start, a first year can be short; without one, the first year listed runs from before the first payment.
                const starts = dealStart
                  ? monthYear(y.i === 0 && monthIndexOf(dealStart.year, dealStart.month) > monthIndexOf(yearStart.year, yearStart.month) ? dealStart : yearStart, "short")
                  : k === 0
                    ? null
                    : monthYear(yearStart, "short");
                const dates = starts ? `${starts} to ${ends}` : `To ${ends}`;
                return (
                  <li key={y.i} className="charge-year">
                    <span className="charge-year-name">{y.name}</span>
                    <span className="charge-year-dates">{dates}</span>
                    <NumberField
                      label={`Charge, ${y.name.toLowerCase()}, ${dates.toLowerCase()}`}
                      hideLabel
                      suffix="%"
                      scale={100}
                      max={100}
                      value={y.rate}
                      onChange={(v) => setYear(y.i, v)}
                      className="charge-year-rate"
                    />
                  </li>
                );
              })}
            </ol>
          )}
          {mode === "yearly" && rates && (
            <p className="charge-actions">
              {rates.length < 10 && (
                <button type="button" className="link-button" onClick={() => setRates([Math.min(1, Math.round(((rates[0] ?? 0) + 0.01) * 1000) / 1000), ...rates])}>
                  Add an earlier year
                </button>
              )}
              {rates.length > 2 && (
                <button type="button" className="link-button link-quiet" onClick={() => setRates(rates.slice(1))}>
                  Remove the earliest year
                </button>
              )}
            </p>
          )}
          <p className="hint charge-hint">
            {mode === "typical"
              ? "Most lenders charge 1% in the final year and 1% more for each year before it, up to 5%. Your mortgage offer gives the real rates; change any here."
              : "Each year runs to the month the charge ends. Your mortgage offer gives the rates."}
            {hidden > 0 && ` ${hidden === 1 ? "One earlier year is" : `${hidden} earlier years are`} before your first payment, so not listed.`}
          </p>
        </>
      )}
    </div>
  );
}

const monthIndexOf = (year: number, month: number): number => year * 12 + month - 1;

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
