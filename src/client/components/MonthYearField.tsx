import { useId } from "react";
import { NumberField } from "./NumberField.js";

export const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString("en-GB", { month: "long" }));

/** The calendar month `count` months after `month`/`year`. */
export function addMonths(month: number, year: number, count: number): { month: number; year: number } {
  const index = year * 12 + month - 1 + count;
  return { month: (index % 12) + 1, year: Math.floor(index / 12) };
}

export function MonthSelect({ value, onChange, label }: { value: number; onChange: (month: number) => void; label?: string }) {
  return (
    <select className="field-input" aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {MONTHS.map((name, i) => (
        <option key={name} value={i + 1}>
          {name}
        </option>
      ))}
    </select>
  );
}

/** A month and a year under one label, e.g. "From: March 2027". */
export function MonthYearField({ label, month, year, onChange }: { label: string; month: number; year: number; onChange: (month: number, year: number) => void }) {
  const id = useId();
  return (
    <div className="field field-month-year" role="group" aria-labelledby={id}>
      <span id={id} className="field-label">
        {label}
      </span>
      <span className="month-year">
        <MonthSelect label={`${label} month`} value={month} onChange={(m) => onChange(m, year)} />
        <NumberField label={`${label} year`} hideLabel value={year} integer min={1900} max={2200} onChange={(y) => onChange(month, y)} className="field-year" />
      </span>
    </div>
  );
}
