import { useId } from "react";
import { DEFAULT_REMORTGAGE_RATE, partTerms, type Plan } from "../../shared/plan.js";
import { usesRates } from "../../shared/rates.js";
import { DEFAULT_ALLOWANCE, type OverpaymentAllowance, type Scenario } from "../../shared/schema.js";
import { ChoiceList, Segmented, type Choice } from "./ChoiceList.js";
import { NumberField } from "./NumberField.js";
import { LenderRates } from "./Rates.js";

const ALLOCATION_OPTIONS: Choice<Plan["allocation"]>[] = [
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

const AFTER_DEAL: { value: Plan["afterDeal"]; label: string }[] = [
  { value: "svr", label: "Revert to the SVR" },
  { value: "remortgage", label: "Remortgage" },
];

const CHARGES: { value: Plan["charge"]; label: string }[] = [
  { value: "typical", label: "Typical" },
  { value: "none", label: "None" },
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

/**
 * The scenario's settings: the term, deal and charge each part has unless it says otherwise, what
 * happens when a deal ends, the lender's rates, the overpayment allowance, and where overpayments go.
 */
export function SettingsPanel({ plan, scenario, onChange }: { plan: Plan; scenario: Scenario; onChange: (next: Partial<Plan>) => void }) {
  const partsTitleId = useId();
  const allowanceId = useId();
  const hasCharge = scenario.parts.some((p) => p.amount > 0 && p.earlyRepaymentCharge);
  const allowance = plan.overpaymentAllowance ?? DEFAULT_ALLOWANCE;
  const setAllowance = (next: Partial<OverpaymentAllowance>) => onChange({ overpaymentAllowance: { ...allowance, ...next } });
  const uses = usesRates(scenario);
  const tracker = scenario.parts.some((p) => p.amount > 0 && p.rateType === "tracker");
  // What happens when a deal ends matters if any part has one, even if deals usually last the whole term.
  const hasDeal = plan.dealYears > 0 || plan.parts.some((p) => partTerms(plan, p).dealLength !== null);

  return (
    <div className="choices" data-tour="settings">
      <section className="settings-group" aria-labelledby={partsTitleId} data-tour="part-settings">
        <h3 id={partsTitleId} className="group-title">
          Each part
        </h3>
        <p className="hint">Every part follows these, from when its payments started, unless you change them for that part.</p>
        <div className="field-row">
          <NumberField label="Mortgage term" suffix="years" integer min={1} max={50} value={plan.termYears} onChange={(v) => onChange({ termYears: v })} className="field-narrow" />
          <NumberField label="Deals last" suffix="years" integer min={0} max={50} value={plan.dealYears} onChange={(v) => onChange({ dealYears: v })} className="field-narrow" />
        </div>
        {plan.dealYears === 0 && <p className="hint">With 0 years, each part keeps its rate for the whole term unless you give it a deal.</p>}
        {hasDeal && (
          <>
            <div className="field-row">
              <Segmented name={`after-deal-${plan.id}`} label="When a deal ends" value={plan.afterDeal} options={AFTER_DEAL} onChange={(v) => onChange({ afterDeal: v })} />
              {plan.afterDeal === "remortgage" && (
                <NumberField
                  label="New rate"
                  suffix="%"
                  scale={100}
                  max={100}
                  value={plan.remortgageRate ?? DEFAULT_REMORTGAGE_RATE}
                  onChange={(v) => onChange({ remortgageRate: v })}
                  className="field-narrow"
                />
              )}
            </div>
            <p className="hint">
              {plan.afterDeal === "svr"
                ? "The part pays your lender's standard variable rate (SVR), below, from the month after its deal ends."
                : "The part moves to a new rate for the rest of its term from the month after its deal ends."}
            </p>
            <Segmented name={`charge-${plan.id}`} label="Early repayment charge" value={plan.charge} options={CHARGES} onChange={(v) => onChange({ charge: v })} />
            <p className="hint">
              {plan.charge === "typical"
                ? "While a deal lasts, overpaying beyond the yearly allowance costs 1% in its final year and 1% more for each year before it, up to 5%. Set a part's own rates from its mortgage offer."
                : "Overpay as much as you like while a deal lasts."}
            </p>
          </>
        )}
      </section>

      {(uses.svr || uses.baseRate) && <LenderRates plan={plan} uses={uses} tracker={tracker} onChange={onChange} />}

      {hasCharge && (
        <div className="field" role="group" aria-labelledby={allowanceId}>
          <span id={allowanceId} className="field-label">
            Yearly overpayment allowance
          </span>
          <p className="hint allowance-hint">
            While a part has an early repayment charge, you can overpay up to this share of what you owe on 1 January each year without
            a charge. Overpay more and the charge is taken on the extra. Your mortgage offer gives the figure.
          </p>
          <div className="allowance-row">
            <NumberField label="Allowance" hideLabel suffix="%" scale={100} max={100} value={allowance.share} onChange={(v) => setAllowance({ share: v })} className="field-narrow" />
            <span className="allowance-text">of what's owed on 1 January</span>
          </div>
          <ChoiceList
            name={`allowance-basis-${plan.id}`}
            label="Counted for"
            value={allowance.basis}
            options={allowanceBasisOptions(allowance.share)}
            onChange={(v) => setAllowance({ basis: v })}
          />
        </div>
      )}

      <div data-tour="payment-choices">
        <ChoiceList
          name={`allocation-${plan.id}`}
          label="Overpayments pay off"
          value={plan.allocation}
          options={ALLOCATION_OPTIONS.filter((o) => o.value !== "within-allowance" || hasCharge || plan.allocation === o.value)}
          onChange={(v) => onChange({ allocation: v })}
        />
        <p className="hint">
          Once a part is paid off, its payment goes to the others, so you keep paying the same each month. When a new rate would lower a
          payment, you keep paying the same too, and the extra comes off what's owed.
        </p>
      </div>
    </div>
  );
}
