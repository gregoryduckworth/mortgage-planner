import { Fragment, useMemo, useState } from "react";
import type { MonthRow } from "../../shared/simulate.js";
import type { Simulated } from "../App.js";
import { money } from "../format.js";

const monthName = (month: number): string =>
  new Date(2000, month - 1, 1).toLocaleDateString("en-GB", { month: "short" });

/**
 * The edited scenario year by year, with each part's balance at the end of the year.
 * Each year expands to show its individual monthly payments.
 */
export function YearTable({ item }: { item: Simulated }) {
  const { scenario, result } = item;
  const parts = scenario.parts.filter((p) => p.amount > 0);
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(() => new Set());

  const monthsByYear = useMemo(() => {
    const map = new Map<number, MonthRow[]>();
    for (const m of result.months) {
      const list = map.get(m.year);
      if (list) list.push(m);
      else map.set(m.year, [m]);
    }
    return map;
  }, [result.months]);

  const toggle = (year: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(year)) next.delete(year);
      else next.add(year);
      return next;
    });

  return (
    <section className="year-table" aria-labelledby="years-title">
      <h2 id="years-title" className="section-title">
        Year by year
      </h2>
      {result.years.length === 0 ? (
        <p className="hint">Nothing to repay yet. Add a part with an amount.</p>
      ) : (
        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th scope="col">Year</th>
                <th scope="col">Interest</th>
                <th scope="col">Payments</th>
                <th scope="col">Overpaid</th>
                <th scope="col">Left to pay</th>
                {parts.map((p) => (
                  <th key={p.id} scope="col" className="col-part">
                    {p.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {result.years.map((y) => {
                const isOpen = expanded.has(y.year);
                return (
                  <Fragment key={y.year}>
                    {/* The whole row toggles. The button keeps it reachable by keyboard; its click bubbles up to here. */}
                    <tr className={isOpen ? "year-row is-open" : "year-row"} onClick={() => toggle(y.year)}>
                      <th scope="row">
                        <button
                          type="button"
                          className="year-toggle"
                          aria-expanded={isOpen}
                          aria-label={`${y.year}, ${isOpen ? "hide" : "show"} monthly payments`}
                        >
                          <svg className="year-chevron" viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                            <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.75" />
                          </svg>
                          {y.year}
                        </button>
                      </th>
                      <td>{money(y.interest)}</td>
                      <td>{money(y.payment)}</td>
                      <td>{y.overpayment ? money(y.overpayment) : "–"}</td>
                      <td className="col-total">{money(y.closing)}</td>
                      {y.partBalances.map((b, i) => (
                        <td key={parts[i]?.id ?? i} className="col-part">
                          {money(b)}
                        </td>
                      ))}
                    </tr>
                    {isOpen &&
                      (monthsByYear.get(y.year) ?? []).map((m) => (
                        <tr key={`${m.year}-${m.month}`} className="month-row">
                          <th scope="row">
                            {monthName(m.month)}
                            <span className="visually-hidden"> {m.year}</span>
                          </th>
                          <td>{money(m.interest, true)}</td>
                          <td>{money(m.payment, true)}</td>
                          <td>{m.overpayment ? money(m.overpayment, true) : "–"}</td>
                          <td className="col-total">{money(m.closing)}</td>
                          {m.partBalances.map((b, i) => (
                            <td key={parts[i]?.id ?? i} className="col-part">
                              {money(b)}
                            </td>
                          ))}
                        </tr>
                      ))}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
