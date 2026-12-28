import { Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/features/client-area/language";

type Props = { placeholder: string; value: string; onChange: (value: string) => void };

export default function ListSearch({ placeholder, value, onChange }: Props) {
  const { t } = useLanguage();
  return (
    <div className="relative mb-4 w-full max-w-sm">
      <Search aria-hidden className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input
        type="search"
        aria-label={t(placeholder)}
        placeholder={t(placeholder)}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-10 bg-card! pl-9"
      />
    </div>
  );
}
