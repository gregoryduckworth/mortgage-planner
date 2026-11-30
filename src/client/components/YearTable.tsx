import { Fragment, useMemo, useState } from "react";
import { allowanceBreaches } from "../../shared/allowance.js";
import { firstOwed, type MonthRow } from "../../shared/simulate.js";
import type { Simulated } from "../App.js";
import { money } from "../format.js";

const monthName = (month: number): string =>
  new Date(2000, month - 1, 1).toLocaleDateString("en-GB", { month: "short" });

/** A part's balance: the amount while it's owed, "Paid off" when it's cleared, then a dash. */
function PartBalances({ balances, before, keys }: { balances: number[]; before: number[]; keys: string[] }) {
  return (
    <>
      {balances.map((b, i) => (
        <td key={keys[i] ?? i} className={b > 0 ? "col-part" : "col-part col-cleared"}>
          {b > 0 ? money(b) : (before[i] ?? 0) > 0 ? "Paid off" : "–"}
        </td>
      ))}
    </>
  );
}

/** What was overpaid, marked when it goes over the allowance while an early repayment charge applies. */
function Overpaid({ value, over, pence = false }: { value: number; over?: { amount: number; charge: number | null }; pence?: boolean }) {
  const text = value ? money(value, pence) : "–";
  if (!over) return <td>{text}</td>;
  const note = `${money(over.amount)} over the overpayment allowance${over.charge !== null ? `, about ${money(over.charge)} in charges` : ""}`;
  return (
    <td>
      <span className="over-allowance" title={note}>
        {text}
        <span className="visually-hidden">, {note}</span>
      </span>
    </td>
  );
}

/**
 * The edited scenario year by year, with each part's balance at the end of the year.
 * Each year expands to show its individual monthly payments.
 */
export function YearTable({ item }: { item: Simulated }) {
  const { scenario, result } = item;
  const parts = useMemo(() => scenario.parts.filter((p) => p.amount > 0), [scenario.parts]);
  const keys = parts.map((p) => p.id);
  // What each part owes before the first payment: nothing yet for one that starts later.
  const amounts = result.startingBalances;
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(() => new Set());

  // From the first month with anything owed: a plan whose parts all start later begins then.
  const shownMonths = useMemo(() => result.months.slice(firstOwed(result)), [result]);
  const firstYear = shownMonths[0]?.year ?? -Infinity;
  const years = result.years.filter((y) => y.year >= firstYear);

  const monthsByYear = useMemo(() => {
    const map = new Map<number, MonthRow[]>();
    for (const m of shownMonths) {
      const list = map.get(m.year);
      if (list) list.push(m);
      else map.set(m.year, [m]);
    }
    return map;
  }, [shownMonths]);

  /** Each month's part balances before it, to tell the month a part is paid off. */
  const balancesBefore = useMemo(() => {
    const map = new Map<MonthRow, number[]>();
    result.months.forEach((m, i) => map.set(m, result.months[i - 1]?.partBalances ?? amounts));
    return map;
  }, [result.months, amounts]);

  /** How far each year goes over the overpayment allowance, across all its parts, and the estimated charge. */
  const overByYear = useMemo(() => {
    const map = new Map<number, { amount: number; charge: number | null }>();
    for (const b of allowanceBreaches(scenario, result)) {
      const sofar = map.get(b.year) ?? { amount: 0, charge: 0 };
      map.set(b.year, {
        amount: sofar.amount + b.over,
        charge: sofar.charge === null || b.charge === null ? null : sofar.charge + b.charge,
      });
    }
    return map;
  }, [scenario, result]);

  const toggle = (year: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(year)) next.delete(year);
      else next.add(year);
      return next;
    });

  return (
    <section className="year-table" aria-labelledby="years-title" data-tour="years">
      <h2 id="years-title" className="section-title">
        Year by year
      </h2>
      {overByYear.size > 0 && (
        <p className="hint table-key">
          <span className="over-allowance">Marked</span> overpayments go over the yearly allowance while an early repayment charge
          applies.
        </p>
      )}
      {years.length === 0 ? (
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
              {years.map((y, yi) => {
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
                      <Overpaid value={y.overpayment} over={overByYear.get(y.year)} />
                      <td className="col-total">{money(y.closing)}</td>
                      <PartBalances balances={y.partBalances} before={years[yi - 1]?.partBalances ?? amounts} keys={keys} />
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
                          <PartBalances balances={m.partBalances} before={balancesBefore.get(m) ?? amounts} keys={keys} />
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
