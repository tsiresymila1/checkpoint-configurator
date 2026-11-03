import { useEffect, useRef } from "react";
export default function SelectionCheckbox({
  label,
  checked,
  partial = false,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  partial?: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = partial;
  }, [partial]);
  return (
    <input
      ref={ref}
      className="row-selection"
      type="checkbox"
      aria-label={label}
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
    />
  );
}
