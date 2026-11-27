import type { Simulated } from "../App.js";
import { duration, money, monthYear, monthsBetween } from "../format.js";

/** The headline for each compared scenario: when it's paid off, and what it costs. */
export function ComparisonStrip({ items }: { items: Simulated[] }) {
  const reference = items[0];
  return (
    <section className="comparison" aria-label="Comparison">
      {items.map((item) => {
        const { scenario, result, baseline } = item;
        const start = { year: scenario.startYear, month: scenario.startMonth };
        const saved = baseline.totalInterest - result.totalInterest;
        const sooner = result.payoff && baseline.payoff ? monthsBetween(result.payoff, baseline.payoff) : 0;
        const versus =
          item !== reference && reference?.result.payoff && result.payoff
            ? monthsBetween(reference.result.payoff, result.payoff)
            : null;

        return (
          <article
            key={scenario.id}
            className="outcome"
            style={{ "--swatch": `var(--series-${scenario.colorSlot})` } as React.CSSProperties}
          >
            <h2 className="outcome-name">{scenario.name || "Untitled"}</h2>
            {result.payoff ? (
              <>
                <p className="outcome-lead">Mortgage-free in</p>
                <p className="outcome-date">{monthYear(result.payoff)}</p>
                <p className="outcome-sub">
                  {duration(monthsBetween(start, result.payoff) + 1)} of payments
                  {versus !== null && versus !== 0 && (
                    <>
                      , {duration(versus)} {versus < 0 ? "sooner" : "later"} than {reference?.scenario.name}
                    </>
                  )}
                </p>
              </>
            ) : result.months.length === 0 ? (
              <p className="outcome-date outcome-date-none">Nothing to repay yet</p>
            ) : (
              <p className="outcome-date outcome-date-none">Not cleared within its terms</p>
            )}
            <dl className="figures">
              <div>
                <dt>Monthly payment</dt>
                <dd>{money(result.startingMonthlyPayment, true)}</dd>
              </div>
              <div>
                <dt>Total interest</dt>
                <dd>{money(result.totalInterest)}</dd>
              </div>
              <div>
                <dt>Overpaid</dt>
                <dd>{money(result.totalOverpaid)}</dd>
              </div>
              {result.totalOverpaid > 0 && (
                <div>
                  <dt>Overpaying saves</dt>
                  <dd>
                    {money(saved)}
                    {baseline.payoff && (
                      <span className="figure-basis">
                        {sooner > 0 ? `${duration(sooner)} sooner than ` : "Compared with "}
                        {monthYear(baseline.payoff)} without overpaying
                      </span>
                    )}
                  </dd>
                </div>
              )}
            </dl>
          </article>
        );
      })}
    </section>
  );
}
