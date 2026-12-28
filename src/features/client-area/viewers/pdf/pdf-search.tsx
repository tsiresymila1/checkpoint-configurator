import { ChevronDown, ChevronUp } from "lucide-react";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { useLanguage } from "@/features/client-area/language";
import type { Actions, Found } from "@/features/client-area/viewers/pdf/start-viewer";
import Tool from "@/features/client-area/viewers/pdf/tool";

type Props = { actions: Actions; found?: Found; onClose: () => void };

export default function PdfSearch({ actions, found, onClose }: Props) {
  const { t } = useLanguage();
  const [query, setQuery] = useState("");
  useEffect(() => () => actions.endSearch(), [actions]);
  const none = !found?.total;
  const answer = none ? t("No result") : t("{n} of {total}", { n: found.current, total: found.total });

  function onKeyDown(event: React.KeyboardEvent) {
    if (event.key === "Enter") actions.search(query, event.shiftKey ? "previous" : "next");
    else if (event.key === "Escape") onClose();
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  return (
    <div role="search" className="flex items-center gap-1 border-b border-border px-2 py-1.5 text-sm">
      <Input
        autoFocus
        type="search"
        value={query}
        aria-label={t("Search in the document")}
        placeholder={t("Search in the document")}
        onChange={(event) => {
          setQuery(event.target.value);
          actions.search(event.target.value);
        }}
        onKeyDown={onKeyDown}
        className="h-8 max-w-72"
      />
      <Tool label="Previous result" icon={ChevronUp} disabled={none} onClick={() => actions.search(query, "previous")} />
      <Tool label="Next result" icon={ChevronDown} disabled={none} onClick={() => actions.search(query, "next")} />
      <span role="status" className="text-muted-foreground">{query && answer}</span>
    </div>
  );
}
