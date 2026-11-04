import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";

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
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const n = Number(draft),
    valid =
      draft.trim() !== "" &&
      Number.isFinite(n) &&
      n >= min &&
      n <= max &&
      (step !== 1 || Number.isInteger(n));
  return (
    <label className="study-field">
      <span>
        {label}
        {unit && <small>{unit}</small>}
      </span>
      <Input
        type="number"
        disabled={disabled}
        min={min}
        max={max}
        step={step}
        value={draft}
        aria-invalid={!valid}
        onChange={(e) => {
          setDraft(e.target.value);
          const v = Number(e.target.value);
          if (
            e.target.value.trim() &&
            Number.isFinite(v) &&
            v >= min &&
            v <= max &&
            (step !== 1 || Number.isInteger(v))
          )
            onChange(v);
        }}
      />
      {!valid && (
        <small role="alert">
          Enter {min}–{max}
          {step === 1 ? " (whole number)" : ""}. Last valid value is retained.
        </small>
      )}
    </label>
  );
}
