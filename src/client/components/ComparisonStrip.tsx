import type { CSSProperties } from "react";
import { firstOwed } from "../../shared/simulate.js";
import type { Simulated } from "../App.js";
import { difference, duration, money, monthYear, monthsBetween } from "../format.js";

/**
 * The headline for each compared scenario: when it's paid off, and what it costs. Every card has the
 * same rows, so the figures line up across scenarios; each one after the first notes where its
 * figures differ from the first's.
 */
export function ComparisonStrip({ items }: { items: Simulated[] }) {
  const reference = items[0];
  return (
    <section className="comparison" aria-label="Comparison" data-tour="results">
      {items.map((item) => {
        const { scenario, result, baseline } = item;
        // Payments count from the first with anything owed, which is later if every part starts later.
        const firstRow = result.months[firstOwed(result)];
        const start = firstRow ? { year: firstRow.year, month: firstRow.month } : { year: scenario.startYear, month: scenario.startMonth };
        const saved = baseline.totalInterest - result.totalInterest;
        const sooner = result.payoff && baseline.payoff ? monthsBetween(result.payoff, baseline.payoff) : 0;
        const other = item === reference ? undefined : reference;
        const versus = other?.result.payoff && result.payoff ? monthsBetween(other.result.payoff, result.payoff) : null;
        const versusName = other?.scenario.name || "Untitled";

        return (
          <article key={scenario.id} className="outcome" style={{ "--swatch": `var(--series-${scenario.colorSlot})` } as CSSProperties}>
            <h2 className="outcome-name">{scenario.name || "Untitled"}</h2>
            {result.payoff ? (
              <>
                <p className="outcome-lead">Mortgage-free in</p>
                <p className="outcome-date">{monthYear(result.payoff)}</p>
                <p className="outcome-sub">
                  {duration(monthsBetween(start, result.payoff) + 1)} of payments
                  {versus !== null && (
                    <>
                      , {versus === 0 ? "the same as" : `${duration(versus)} ${versus < 0 ? "sooner than" : "later than"}`} {versusName}
                    </>
                  )}
                </p>
              </>
            ) : (
              <>
                <p className="outcome-lead" />
                <p className="outcome-date outcome-date-none">{result.months.length === 0 ? "Nothing to repay yet" : "Not cleared within its terms"}</p>
                <p className="outcome-sub" />
              </>
            )}
            <dl className="figures">
              <Figure
                label="Monthly payment"
                value={money(result.startingMonthlyPayment, true)}
                note={other && difference(result.startingMonthlyPayment, other.result.startingMonthlyPayment, true, " a month")}
              />
              <Figure label="Total interest" value={money(result.totalInterest)} note={other && difference(result.totalInterest, other.result.totalInterest)} />
              <Figure label="Overpaid" value={money(result.totalOverpaid)} note={other && difference(result.totalOverpaid, other.result.totalOverpaid)} />
              {result.totalOverpaid > 0 ? (
                <Figure
                  label="Overpaying saves"
                  value={money(saved)}
                  note={sooner > 0 ? `${duration(sooner)} sooner` : "No sooner"}
                  title={baseline.payoff ? `Without overpaying: mortgage-free in ${monthYear(baseline.payoff)}` : undefined}
                />
              ) : (
                <Figure label="Overpaying saves" value="–" note="No overpayments" />
              )}
            </dl>
          </article>
        );
      })}
    </section>
  );
}

function Figure({ label, value, note, title }: { label: string; value: string; note?: string | null; title?: string }) {
  return (
    <div title={title}>
      <dt>{label}</dt>
      <dd>
        {value}
        {note && <span className="figure-basis">{note}</span>}
      </dd>
    </div>
  );
}
