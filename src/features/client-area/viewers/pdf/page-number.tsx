import { useState } from "react";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/features/client-area/language";

type Props = { page: number; total: number; disabled: boolean; onOpen: (page: number) => void };

/** The current page, which can be typed. */
export default function PageNumber({ page, total, disabled, onOpen }: Props) {
  const { t } = useLanguage();
  const [typed, setTyped] = useState(String(page));
  const back = () => setTyped(String(page));
  return (
    <span className="flex items-center gap-1.5">
      <Input
        inputMode="numeric"
        aria-label={t("Page number")}
        value={typed}
        disabled={disabled}
        onChange={(event) => setTyped(event.target.value.replace(/\D/g, ""))}
        onBlur={back}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          event.preventDefault();
          onOpen(Number(typed));
          back();
        }}
        className="h-8 w-12 px-1 text-center"
      />
      <span className="whitespace-nowrap text-muted-foreground">/ {total || "–"}</span>
    </span>
  );
}
