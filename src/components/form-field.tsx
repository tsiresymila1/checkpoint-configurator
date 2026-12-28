import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export type Field = {
  name: string;
  label: string;
  value?: string | null;
  type?: "text" | "date" | "password" | "new-password" | "textarea" | "select" | "file";
  options?: { value: string; label: string }[];
  required?: boolean;
  /** The types of file, for a "file" field. */
  accept?: string;
  onChange?: (value: string) => void;
};

export function FormField({ label, ...field }: Field) {
  return (
    <label className={cn("grid gap-1.5 text-sm font-medium", field.type === "textarea" && "col-span-full")}>
      {label}
      <Control {...field} />
    </label>
  );
}

function Control({ name, value, type = "text", options, required, accept, onChange }: Omit<Field, "label">) {
  const common = { name, required, defaultValue: value ?? "" };
  if (type === "file") return <Input type="file" name={name} required={required} accept={accept} multiple />;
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
  return <Input {...common} type={type} />;
}
