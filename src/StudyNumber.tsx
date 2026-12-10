import { useEffect, useId, useState } from "react";
import { Input } from "@/components/ui/input";

/** A length can be read and typed in feet or inches, line by line. The choice is a habit of the person: kept in the
 *  browser, never in the study. `factor` turns a value of the field's own unit into the unit shown. */
export function useLengthUnit(name: string, unit: string) {
  const key = `study-unit:${name}`,
    switchable = unit === "ft" || unit === "in";
  const [chosen, setChosen] = useState(() => {
    try { return localStorage.getItem(key); } catch { return null; }
  });
  const shown = switchable && (chosen === "ft" || chosen === "in") ? chosen : unit;
  const factor = shown === unit ? 1 : shown === "in" ? 12 : 1 / 12;
  const toggle = () => {
    const next = shown === "ft" ? "in" : "ft";
    setChosen(next);
    try { localStorage.setItem(key, next); } catch { /* Kept for this visit only. */ }
  };
  return { shown, factor, switchable, toggle };
}
export const inUnit = (value: number, factor: number) => Math.round(value * factor * 10000) / 10000;

export function UnitSwitch({ unit, onClick }: { unit: string; onClick: () => void }) {
  return (
    <button type="button" className="study-unit" title={`Show in ${unit === "ft" ? "inches" : "feet"}`} onClick={onClick}>
      {unit} ⇄
    </button>
  );
}

export default function StudyNumber({
  label,
  value,
  min = 0,
  max = 1000,
  step = 0.5,
  unit = "",
  onChange,
  disabled = false,
}: {
  label: string;
  disabled?: boolean;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  const id = useId(),
    { shown, factor, switchable, toggle } = useLengthUnit(label, unit),
    here = inUnit(value, factor),
    low = inUnit(min, factor),
    high = inUnit(max, factor);
  const [draft, setDraft] = useState(String(here));
  // What is being typed stays as typed while it says the same length.
  useEffect(() => setDraft((d) => (d.trim() && Math.abs(Number(d) - here) < 1e-3 ? d : String(here))), [here]);
  const n = Number(draft),
    valid =
      draft.trim() !== "" &&
      Number.isFinite(n) &&
      n >= low - 1e-3 &&
      n <= high + 1e-3 &&
      (step !== 1 || Number.isInteger(n));
  return (
    <label className="study-field" htmlFor={id}>
      <span>
        {label}
        {switchable ? <UnitSwitch unit={shown} onClick={toggle} /> : unit && <small>{unit}</small>}
      </span>
      <Input
        id={id}
        type="number"
        disabled={disabled}
        min={low}
        max={high}
        step={factor === 1 ? step : "any"}
        value={draft}
        aria-invalid={!valid}
        onChange={(e) => {
          setDraft(e.target.value);
          const v = Number(e.target.value);
          if (
            e.target.value.trim() &&
            Number.isFinite(v) &&
            v >= low - 1e-3 &&
            v <= high + 1e-3 &&
            (step !== 1 || Number.isInteger(v))
          )
            onChange(factor === 1 ? v : v / factor);
        }}
      />
      {!valid && (
        <small role="alert">
          Enter {low}–{high}
          {step === 1 ? " (whole number)" : ""}. Last valid value is retained.
        </small>
      )}
    </label>
  );
}
