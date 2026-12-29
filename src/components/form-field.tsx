import { useId, useState } from "react";
import PasswordGenerator from "@/components/password-generator";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type Field = {
  name: string;
  label: string;
  value?: string | null;
  type?: "text" | "email" | "number" | "date" | "password" | "new-password" | "chosen-password" | "textarea" | "select" | "checks" | "file";
  /** The options already checked, for "checks". Read them with `form.getAll(name)`. */
  values?: string[];
  options?: { value: string; label: string }[];
  required?: boolean;
  placeholder?: string;
  /** The types of file, for a "file" field. */
  accept?: string;
  /** Only one file. */
  single?: boolean;
  onChange?: (value: string) => void;
};

export function FormField({ label, ...field }: Field) {
  if (field.type === "checks") return <Checks label={label} {...field} />;
  if (field.type === "chosen-password") return <ChosenPassword label={label} {...field} />;
  return (
    <label className={cn("grid gap-1.5 text-sm font-medium", field.type === "textarea" && "col-span-full")}>
      {label}
      <Control {...field} />
    </label>
  );
}

/** A password chosen for someone else: it can be generated, then copied to be given. */
function ChosenPassword({ name, label, required, placeholder }: Field) {
  const id = useId();
  const [value, setValue] = useState("");
  return (
    <div className="grid gap-1.5 text-sm font-medium">
      <label htmlFor={id}>{label}</label>
      <Input id={id} name={name} type="password" autoComplete="new-password" minLength={12} maxLength={128} required={required} placeholder={placeholder} value={value} onChange={(event) => setValue(event.target.value)} />
      <PasswordGenerator value={value} onGenerate={setValue} />
    </div>
  );
}

function Checks({ name, label, values = [], options = [] }: Field) {
  return (
    <fieldset className="grid gap-1.5 text-sm">
      <legend className="mb-1.5 font-medium">{label}</legend>
      <div className="grid max-h-52 gap-1 overflow-y-auto rounded-md border border-input p-2">
        {options.map((option) => (
          <label key={option.value} className="flex items-center gap-2.5 rounded px-1.5 py-1 hover:bg-accent">
            <input type="checkbox" name={name} value={option.value} defaultChecked={values.includes(option.value)} className="size-4 accent-primary" />
            {option.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function Control({ name, value, type = "text", options, required, placeholder, accept, single, onChange }: Omit<Field, "label" | "values">) {
  const common = { name, required, placeholder, defaultValue: value ?? "" };
  if (type === "file") return <Input type="file" name={name} required={required} accept={accept} multiple={!single} />;
  if (type === "textarea") return <Textarea {...common} rows={3} />;
  if (type === "select")
    return (
      <select
        {...common}
        onChange={(event) => onChange?.(event.target.value)}
        className="h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm"
      >
        {options?.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  if (type === "password") return <Input {...common} type="password" autoComplete="current-password" />;
  if (type === "new-password")
    return <Input {...common} type="password" autoComplete="new-password" minLength={12} maxLength={128} />;
  return <Input {...common} type={type} step="any" />;
}
