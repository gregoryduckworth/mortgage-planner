import { useState, type CSSProperties } from "react";
import { CartesianGrid, Line, LineChart, ReferenceDot, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Simulated } from "../App.js";
import { money, monthYear } from "../format.js";

type Point = { t: number } & Record<string, number | null>;

const toIndex = (year: number, month: number) => year * 12 + (month - 1);
const fromIndex = (t: number) => ({ year: Math.floor(t / 12), month: (t % 12) + 1 });

/** One point per month: each scenario's balance, from its opening balance until it's cleared. */
function buildSeries(items: Simulated[]): Point[] {
  const byMonth = new Map<number, Point>();
  const at = (t: number) => {
    let point = byMonth.get(t);
    if (!point) byMonth.set(t, (point = { t } as Point));
    return point;
  };
  for (const { scenario, result } of items) {
    const first = result.months[0];
    if (!first) continue;
    at(toIndex(scenario.startYear, scenario.startMonth) - 1)[scenario.id] = first.opening;
    for (const m of result.months) at(toIndex(m.year, m.month))[scenario.id] = m.closing;
  }
  return [...byMonth.values()].sort((a, b) => a.t - b.t);
}

export function BalanceChart({ items }: { items: Simulated[] }) {
  const [asTable, setAsTable] = useState(false);
  const data = buildSeries(items);
  const first = data[0]?.t ?? 0;
  const last = data.at(-1)?.t ?? 0;
  const yearTicks: number[] = [];
  const step = last - first > 20 * 12 ? 5 : 2;
  for (let y = fromIndex(first).year + 1; toIndex(y, 1) <= last; y++) if (y % step === 0) yearTicks.push(toIndex(y, 1));

  return (
    <section className="chart-block" aria-labelledby="chart-title">
      <div className="chart-head">
        <h2 id="chart-title" className="section-title">Balance left to pay</h2>
        <ul className="legend" aria-label="Legend">
          {items.map(({ scenario }) => (
            <li key={scenario.id} style={{ "--swatch": `var(--series-${scenario.colorSlot})` } as CSSProperties}>
              {scenario.name || "Untitled"}
            </li>
          ))}
        </ul>
        <button type="button" className="link-button" onClick={() => setAsTable((v) => !v)}>
          {asTable ? "Show chart" : "Show as table"}
        </button>
      </div>

      {asTable ? (
        <BalanceTable items={items} />
      ) : (
        <div className="chart" role="img" aria-label="Line chart of the balance left to pay over time for each compared scenario">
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
                tickFormatter={(v: number) => (v === 0 ? "£0" : `£${Math.round(v / 1000)}k`)}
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
                      {items.map(({ scenario }) => {
                        const value = point?.[scenario.id];
                        if (value === undefined || value === null) return null;
                        return (
                          <p key={scenario.id} style={{ "--swatch": `var(--series-${scenario.colorSlot})` } as CSSProperties}>
                            <span className="tooltip-name">{scenario.name}</span> {money(value)}
                          </p>
                        );
                      })}
                    </div>
                  );
                }}
              />
              {items.map(({ scenario }) => (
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
                result.payoff ? (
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
