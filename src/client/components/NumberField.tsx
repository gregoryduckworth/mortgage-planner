import { useEffect, useState } from "react";
import { parseNumberInput } from "../format.js";

interface Props {
  label: string;
  value: number;
  onChange: (value: number) => void;
  /** Shown before the box, e.g. "£". */
  prefix?: string;
  /** Shown after the box, e.g. "%" or "years". */
  suffix?: string;
  /** Multiply for display: 100 shows 0.045 as 4.5. */
  scale?: number;
  min?: number;
  max?: number;
  /** Only accept whole numbers (terms, months, years). */
  integer?: boolean;
  hideLabel?: boolean;
  className?: string;
}

/**
 * A number box that lets you type freely ("3.", "") and only reports values that parse,
 * so half-typed numbers never reach the calculation.
 */
export function NumberField(props: Props) {
  const { label, value, onChange, prefix, suffix, scale = 1, min = 0, max = Infinity, integer, hideLabel, className } = props;
  const shown = Number((value * scale).toFixed(6));
  const isMoney = prefix === "£";
  // Amounts read more easily as 142,350.75; whole-number fields (years, terms, months) stay plain.
  const format = (n: number) =>
    integer
      ? String(n)
      : n.toLocaleString("en-GB", {
          // Pounds with pence show both digits: 9,420.50, not 9,420.5.
          minimumFractionDigits: isMoney && !Number.isInteger(n) ? 2 : 0,
          maximumFractionDigits: 6,
        });
  const [text, setText] = useState(format(shown));

  // Follow changes made elsewhere, but leave a half-typed value alone while it still means the same number.
  useEffect(() => {
    setText((current) => (parseNumberInput(current, isMoney) === shown ? current : format(shown)));
  }, [shown]);

  return (
    <label className={`field ${className ?? ""}`}>
      <span className={hideLabel ? "visually-hidden" : "field-label"}>{label}</span>
      <span className="field-box">
        {prefix && <span className="field-affix">{prefix}</span>}
        <input
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const parsed = parseNumberInput(e.target.value, isMoney);
            const valid = parsed !== null && parsed >= min && parsed <= max;
            if (valid && (!integer || Number.isInteger(parsed))) onChange(parsed / scale);
          }}
          onBlur={() => setText(format(shown))}
        />
        {suffix && <span className="field-affix">{suffix}</span>}
      </span>
    </label>
  );
}
