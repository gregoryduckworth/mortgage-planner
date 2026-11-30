import { useState, type CSSProperties } from "react";
import { CartesianGrid, Line, LineChart, ReferenceDot, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { firstOwed } from "../../shared/simulate.js";
import type { Simulated } from "../App.js";
import { money, monthYear } from "../format.js";

type Point = { t: number } & Record<string, number | null>;

const toIndex = (year: number, month: number) => year * 12 + (month - 1);
const fromIndex = (t: number) => ({ year: Math.floor(t / 12), month: (t % 12) + 1 });

/**
 * One point per month: each scenario's balance, from what's owed before its first payment until it's
 * cleared. A scenario whose parts all start later begins when the first is borrowed.
 */
function buildSeries(items: Simulated[]): Point[] {
  const byMonth = new Map<number, Point>();
  const at = (t: number) => {
    let point = byMonth.get(t);
    if (!point) byMonth.set(t, (point = { t } as Point));
    return point;
  };
  for (const { scenario, result } of items) {
    const months = result.months.slice(firstOwed(result));
    const first = months[0];
    if (!first) continue;
    at(toIndex(first.year, first.month) - 1)[scenario.id] = first.opening;
    for (const m of months) at(toIndex(m.year, m.month))[scenario.id] = m.closing;
  }
  return [...byMonth.values()].sort((a, b) => a.t - b.t);
}

/**
 * One point per month: how much more (positive) or less (negative) each scenario after the first
 * owes than the first. A scenario that's been paid off owes nothing, so it can still be compared.
 */
function buildDifferences(items: Simulated[], balances: Point[]): Point[] {
  const [reference, ...others] = items;
  if (!reference) return [];
  const ends = new Map(items.map(({ scenario, result }) => [scenario.id, result.payoff ? toIndex(result.payoff.year, result.payoff.month) : Infinity]));
  const owed = (point: Point, id: string): number | undefined => {
    const value = point[id];
    if (typeof value === "number") return value;
    return point.t > (ends.get(id) ?? Infinity) ? 0 : undefined;
  };
  return balances.map((point) => {
    const row = { t: point.t } as Point;
    const base = owed(point, reference.scenario.id);
    for (const { scenario } of others) {
      const value = owed(point, scenario.id);
      row[scenario.id] = base === undefined || value === undefined ? null : Math.round((value - base) * 100) / 100;
    }
    return row;
  });
}

/** £360k, £1.5k, −£2k: short amounts for an axis. */
function axisMoney(value: number): string {
  const sign = value < 0 ? "−" : "";
  const abs = Math.abs(value);
  if (abs === 0) return "£0";
  if (abs < 1000) return `${sign}£${Math.round(abs)}`;
  const k = abs / 1000;
  return `${sign}£${k < 10 && !Number.isInteger(k) ? k.toFixed(1) : Math.round(k)}k`;
}

const owedVersus = (value: number, name: string): string =>
  Math.abs(value) < 0.5 ? `the same as ${name}` : `${money(Math.abs(value))} ${value > 0 ? "more" : "less"} than ${name}`;

type View = "balance" | "difference";

export function BalanceChart({ items }: { items: Simulated[] }) {
  const [asTable, setAsTable] = useState(false);
  const [chosenView, setView] = useState<View>("balance");
  const view: View = items.length > 1 ? chosenView : "balance";
  const reference = items[0];
  const referenceName = reference?.scenario.name || "Untitled";
  const others = items.slice(1);
  const balances = buildSeries(items);
  const data = view === "balance" ? balances : buildDifferences(items, balances);
  const lines = view === "balance" ? items : others;
  const first = data[0]?.t ?? 0;
  const last = data.at(-1)?.t ?? 0;
  const yearTicks: number[] = [];
  const step = last - first > 20 * 12 ? 5 : 2;
  for (let y = fromIndex(first).year + 1; toIndex(y, 1) <= last; y++) if (y % step === 0) yearTicks.push(toIndex(y, 1));

  return (
    <section className="chart-block" aria-labelledby="chart-title" data-tour="chart">
      <div className="chart-head">
        <h2 id="chart-title" className="section-title">
          {view === "balance" ? "Balance left to pay" : `Owed compared with ${referenceName}`}
        </h2>
        <ul className="legend" aria-label="Legend">
          {view === "difference" && reference && (
            <li className="legend-reference" style={{ "--swatch": `var(--series-${reference.scenario.colorSlot})` } as CSSProperties}>
              {referenceName}
            </li>
          )}
          {lines.map(({ scenario }) => (
            <li key={scenario.id} style={{ "--swatch": `var(--series-${scenario.colorSlot})` } as CSSProperties}>
              {scenario.name || "Untitled"}
            </li>
          ))}
        </ul>
        {items.length > 1 && (
          <fieldset className="segmented segmented-small">
            <legend className="visually-hidden">Chart shows</legend>
            {(
              [
                { value: "balance", label: "Balance" },
                { value: "difference", label: "Difference" },
              ] as const
            ).map((v) => (
              <label key={v.value} className="segment">
                <input type="radio" name="chart-view" value={v.value} checked={view === v.value} onChange={() => setView(v.value)} />
                <span>{v.label}</span>
              </label>
            ))}
          </fieldset>
        )}
        <button type="button" className="link-button" onClick={() => setAsTable((v) => !v)}>
          {asTable ? "Show chart" : "Show as table"}
        </button>
      </div>
      {view === "difference" && (
        <p className="chart-note">Above the line, a plan owes more than {referenceName} at that point; below it, less.</p>
      )}

      {asTable ? (
        view === "balance" ? (
          <BalanceTable items={items} />
        ) : (
          <DifferenceTable others={others} data={data} referenceName={referenceName} />
        )
      ) : (
        <div
          className="chart"
          role="img"
          aria-label={
            view === "balance"
              ? "Line chart of the balance left to pay over time for each compared scenario"
              : `Line chart of how much more or less each scenario owes than ${referenceName} over time`
          }
        >
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={data} margin={{ top: 28, right: 44, bottom: 4, left: 8 }}>
              <CartesianGrid vertical={false} stroke="var(--grid)" />
              <XAxis
                dataKey="t"
                type="number"
                domain={[first, last]}
                ticks={yearTicks}
                tickFormatter={(t: number) => String(fromIndex(t).year)}
                stroke="var(--axis)"
                tick={{ fill: "var(--ink-2)", fontSize: 12 }}
                tickLine={false}
              />
              <YAxis
                tickFormatter={axisMoney}
                stroke="var(--axis)"
                tick={{ fill: "var(--ink-2)", fontSize: 12 }}
                tickLine={false}
                axisLine={false}
                width={56}
              />
              <Tooltip
                cursor={{ stroke: "var(--ink-2)", strokeWidth: 1, strokeDasharray: "3 3" }}
                isAnimationActive={false}
                content={({ active, label }) => {
                  if (!active || typeof label !== "number") return null;
                  const point = data.find((p) => p.t === label);
                  return (
                    <div className="tooltip">
                      <p className="tooltip-date">{monthYear(fromIndex(label))}</p>
                      {lines.map(({ scenario }) => {
                        const value = point?.[scenario.id];
                        if (value === undefined || value === null) return null;
                        return (
                          <p key={scenario.id} style={{ "--swatch": `var(--series-${scenario.colorSlot})` } as CSSProperties}>
                            <span className="tooltip-name">{scenario.name}</span>{" "}
                            {view === "balance" ? money(value) : owedVersus(value, referenceName)}
                          </p>
                        );
                      })}
                    </div>
                  );
                }}
              />
              {view === "difference" && <ReferenceLine y={0} ifOverflow="extendDomain" stroke={`var(--series-${reference?.scenario.colorSlot ?? 0})`} strokeWidth={2} strokeDasharray="4 4" />}
              {lines.map(({ scenario }) => (
                <Line
                  key={scenario.id}
                  dataKey={scenario.id}
                  name={scenario.name}
                  type="linear"
                  stroke={`var(--series-${scenario.colorSlot})`}
                  strokeWidth={2}
                  dot={false}
                  activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              ))}
              {items.map(({ scenario, result }, i) =>
                view === "balance" && result.payoff ? (
                  <ReferenceDot
                    key={`payoff-${scenario.id}`}
                    x={toIndex(result.payoff.year, result.payoff.month)}
                    y={0}
                    r={4}
                    fill={`var(--series-${scenario.colorSlot})`}
                    stroke="var(--surface)"
                    strokeWidth={2}
                    label={(props: { viewBox?: { x?: number; y?: number; width?: number } }) => (
                      <PayoffLabel viewBox={props.viewBox} text={monthYear(result.payoff!, "short")} rise={12 + i * 16} />
                    )}
                  />
                ) : null,
              )}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </section>
  );
}

/** Payoff date above its dot, with a halo in the chart's surface colour so crossing lines don't swallow it. */
function PayoffLabel({ viewBox, text, rise }: { viewBox?: { x?: number; y?: number; width?: number }; text: string; rise: number }) {
  const x = (viewBox?.x ?? 0) + (viewBox?.width ?? 0) / 2;
  const y = (viewBox?.y ?? 0) - rise + 8;
  return (
    <text x={x} y={y} textAnchor="middle" fontSize={12} fill="var(--ink)" stroke="var(--surface)" strokeWidth={4} paintOrder="stroke">
      {text}
    </text>
  );
}

/** The chart's data as a table: each compared scenario's balance at the end of every year. */
function BalanceTable({ items }: { items: Simulated[] }) {
  const years = [...new Set(items.flatMap(({ result }) => result.years.map((y) => y.year)))].sort((a, b) => a - b);
  return (
    <div className="table-scroll">
      <table className="data-table">
        <caption className="visually-hidden">Balance at the end of each year</caption>
        <thead>
          <tr>
            <th scope="col">End of</th>
            {items.map(({ scenario }) => (
              <th key={scenario.id} scope="col">
                {scenario.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {years.map((year) => (
            <tr key={year}>
              <th scope="row">{year}</th>
              {items.map(({ scenario, result }) => {
                const row = result.years.find((y) => y.year === year);
                return <td key={scenario.id}>{row ? money(row.closing) : "–"}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The difference view as a table: how much more or less each scenario owes at the end of every year. */
function DifferenceTable({ others, data, referenceName }: { others: Simulated[]; data: Point[]; referenceName: string }) {
  const endOfYear = new Map<number, Point>();
  for (const point of data) endOfYear.set(fromIndex(point.t).year, point);
  return (
    <div className="table-scroll">
      <table className="data-table">
        <caption className="visually-hidden">Owed at the end of each year compared with {referenceName}</caption>
        <thead>
          <tr>
            <th scope="col">End of</th>
            {others.map(({ scenario }) => (
              <th key={scenario.id} scope="col">
                {scenario.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {[...endOfYear].map(([year, point]) => (
            <tr key={year}>
              <th scope="row">{year}</th>
              {others.map(({ scenario }) => {
                const value = point[scenario.id];
                return (
                  <td key={scenario.id}>
                    {typeof value !== "number" ? "–" : Math.abs(value) < 0.5 ? "Same" : `${money(Math.abs(value))} ${value > 0 ? "more" : "less"}`}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
