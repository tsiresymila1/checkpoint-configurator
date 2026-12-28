import { cn } from "@/lib/utils";

export type Source = "zoho" | "simple";

const SOURCES: { id: Source; title: string; text: string }[] = [
  { id: "zoho", title: "Import from Zoho", text: "Choose a deal. Its number, name and client are filled in." },
  { id: "simple", title: "Simple project", text: "Type the project yourself, without Zoho." },
];

type Props = { source: Source; onChange: (source: Source) => void };

export default function SourceChoice({ source, onChange }: Props) {
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="sr-only">Where the project comes from</legend>
      {SOURCES.map(({ id, title, text }) => (
        <label
          key={id}
          className={cn(
            "flex cursor-pointer items-start gap-3 rounded-lg border p-4 has-focus-visible:ring-2 has-focus-visible:ring-ring",
            source === id ? "border-[#258f89] bg-[#258f89]/8" : "border-border hover:bg-muted",
          )}
        >
          <input
            type="radio"
            className="mt-1 size-4 accent-[#258f89]"
            checked={source === id}
            onChange={() => onChange(id)}
          />
          <span>
            <span className="block text-sm font-medium">{title}</span>
            <span className="mt-1 block text-sm text-muted-foreground">{text}</span>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
