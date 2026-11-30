import { useId } from "react";

export interface Choice<T extends string> {
  value: T;
  label: string;
  description: string;
}

/** A set of options shown all at once, each with a line on what it does, so choosing one moves nothing. */
export function ChoiceList<T extends string>({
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

/** A row of a few short options under a label, such as Fixed, Tracker or Variable. */
export function Segmented<T extends string>({
  name,
  label,
  value,
  options,
  onChange,
}: {
  name: string;
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const labelId = useId();
  return (
    <div className="field segmented-field">
      <span id={labelId} className="field-label">
        {label}
      </span>
      <fieldset className="segmented segmented-small" aria-labelledby={labelId}>
        {options.map((o) => (
          <label key={o.value} className="segment">
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span>{o.label}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
