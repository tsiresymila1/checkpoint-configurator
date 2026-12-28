import { Link } from "react-router";
import { useLanguage } from "@/features/client-area/language";

export type Tab = { key: string; label: string; count?: number };

/** The parts of a project. The one shown is in the address, so a link can open it. */
export default function Tabs({ tabs, current }: { tabs: Tab[]; current: string }) {
  const { t } = useLanguage();
  return (
    <nav aria-label={t("Sections")} className="mb-6 flex gap-6 overflow-x-auto border-b border-border">
      {tabs.map(({ key, label, count }) => (
        <Link
          key={key}
          to={`?tab=${key}`}
          replace
          preventScrollReset
          aria-current={key === current ? "page" : undefined}
          className="border-b-2 border-transparent py-2.5 whitespace-nowrap text-muted-foreground! hover:text-foreground! aria-[current=page]:border-brand-aqua aria-[current=page]:font-medium aria-[current=page]:text-foreground!"
        >
          {t(label)}
          {!!count && <span className="ml-1.5 text-xs text-muted-foreground">{count}</span>}
        </Link>
      ))}
    </nav>
  );
}
