import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";

/** A number that may stay unknown: an empty field says so. */
export default function OptionalNumber({ label, value, max, unit, onChange }: { label: string; value?: number; max: number; unit?: string; onChange: (v?: number) => void }) {
  const [draft, setDraft] = useState(value?.toString() ?? "");
  useEffect(() => setDraft((d) => (d.trim() && Number(d) === value ? d : (value?.toString() ?? ""))), [value]);
  const number = Number(draft),
    bad = !!draft.trim() && !(Number.isInteger(number) && number >= 0 && number <= max);
  return (
    <label className="study-field">
      <span>{label}{unit && <small>{unit}</small>}</span>
      <Input type="number" min={0} max={max} step={1} placeholder="Not known" value={draft} aria-invalid={bad} onChange={(e) => {
        const text = e.target.value, v = Number(text);
        setDraft(text);
        if (!text.trim()) onChange(undefined);
        else if (Number.isInteger(v) && v >= 0 && v <= max) onChange(v);
      }} />
      {bad && <small role="alert">Enter a whole number up to {max.toLocaleString("en-CA")}.</small>}
    </label>
  );
}
